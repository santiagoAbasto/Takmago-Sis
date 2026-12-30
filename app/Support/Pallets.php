<?php

namespace App\Support;

use App\Enums\Sistema;
use App\Models\PalletSalida;
use App\Models\Pedido;
use App\Models\PedidoItem;
use App\Models\Producto;
use App\Models\StockMovimiento;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Pallets con etiqueta: de dónde salió cada uno y a dónde fue. No se guarda una fila por pallet: salen de la producción
 * («285-1» es el primero de la producción 285) y solo se registra lo que se escanea (PalletSalida).
 *
 * El pedido ya descontó el stock al cargarse, así que escanear un pallet no lo descuenta otra vez: cubre lo que el pedido
 * ya pedía y, si trae de más, eso se le suma. El stock sale del lote del pallet, que es el que de verdad se va.
 */
final class Pallets
{
    /**
     * Lee lo que mandó el lector o la cámara: el QR completo, la barra («364-285-1») o el número escrito a mano. Vale lo
     * último, «285-1», con cualquier separador: un lector con otro idioma de teclado manda el guion como apóstrofo.
     *
     * @return array{StockMovimiento, int}|null la producción y cuál de sus pallets es
     */
    public static function leer(string $codigo): ?array
    {
        if (! preg_match('/(\d{1,15})\D(\d{1,6})\s*$/', $codigo, $m)) {
            return null;
        }

        $produccion = StockMovimiento::query()->where('tipo', 'produccion')->find((int) $m[1]);

        return $produccion && $m[2] >= 1 && $m[2] <= $produccion->pallets() ? [$produccion, (int) $m[2]] : null;
    }

    /** Cuánto queda en el pallet. */
    public static function restante(StockMovimiento $produccion, int $orden): int
    {
        return $produccion->porPallet() - (int) $produccion->salidas()->where('orden', $orden)->sum('cajones');
    }

    /** Cuánto le falta escanear a un pedido de un producto. */
    public static function pendiente(Pedido $pedido, int $productoId): int
    {
        return max(0, (int) $pedido->items()->where('producto_id', $productoId)->sum('cajones')
            - (int) PalletSalida::query()->where('pedido_id', $pedido->id)->whereHas('produccion', fn ($q) => $q->where('producto_id', $productoId))->sum('cajones'));
    }

    /**
     * Suma un pallet (o parte) a un pedido que sigue en el depósito. Sin $cajones va el pallet entero, pero solo si el
     * pedido lo pide completo: si no, devuelve false para que quien escanea diga cuánto pone.
     */
    public static function sumarAPedido(int $pedidoId, StockMovimiento $produccion, int $orden, ?int $cajones, int $userId): bool
    {
        return DB::transaction(function () use ($pedidoId, $produccion, $orden, $cajones, $userId) {
            $pedido = self::pedidoAbierto($pedidoId);
            $restante = self::exigirRestante($produccion, $orden, $cajones);

            if ($cajones === null && self::pendiente($pedido, $produccion->producto_id) < $restante) {
                return false;
            }

            $cajones ??= $restante;
            $lote = self::claveDe($produccion);
            $escaneado = self::escaneado($pedido);
            $items = $pedido->items()->where('producto_id', $produccion->producto_id)->get();
            $linea = $items->first(fn (PedidoItem $it) => self::clave($it) === $lote) ?? $pedido->items()->make([
                'producto_id' => $produccion->producto_id,
                'deposito_id' => $produccion->deposito_id,
                'vencimiento' => $produccion->vence(),
                'cajones' => 0,
            ]);
            $falta = $cajones;

            // Cubre primero lo pedido de su mismo lote y después lo que el pedido esperaba sacar de otro.
            foreach ($items->sortByDesc(fn (PedidoItem $it) => self::clave($it) === $lote) as $item) {
                $yaEscaneado = min($item->cajones, $escaneado[self::clave($item)] ?? 0);
                $escaneado[self::clave($item)] = ($escaneado[self::clave($item)] ?? 0) - $yaEscaneado;
                $cubre = min($falta, $item->cajones - $yaEscaneado);
                $item->cajones -= $cubre;
                $falta -= $cubre;
            }

            $linea->cajones += $cajones;
            $items->push($linea)->each(fn (PedidoItem $it) => $it->cajones > 0 ? $it->save() : $it->delete());

            $produccion->salidas()->create(['orden' => $orden, 'cajones' => $cajones, 'agregados' => $falta, 'pedido_id' => $pedido->id, 'user_id' => $userId]);
            $pedido->syncStock($userId);

            return true;
        });
    }

    /** Saca un pallet (o parte) del stock general: queda como un ajuste, con motivo, en «Ajustes de stock». */
    public static function sacar(StockMovimiento $produccion, int $orden, int $cajones, string $motivo, int $userId): void
    {
        DB::transaction(function () use ($produccion, $orden, $cajones, $motivo, $userId) {
            self::exigirRestante($produccion, $orden, $cajones);
            $ajuste = self::ajustar($produccion, -$cajones, "Pallet {$produccion->id}-{$orden}: {$motivo}", $userId);
            $produccion->salidas()->create(['orden' => $orden, 'cajones' => $cajones, 'ajuste_id' => $ajuste->id, 'user_id' => $userId]);
        });
    }

    /**
     * Deshace un escaneo: el pallet vuelve a estar en el depósito y el pedido (o el stock) queda con la cantidad de antes.
     * shortcut: el pedido sigue esperando el lote del pallet que se quitó, guardar el lote original si alguna vez importa.
     */
    public static function deshacer(PalletSalida $salida, int $userId): void
    {
        $produccion = $salida->produccion;

        DB::transaction(function () use ($salida, $produccion, $userId) {
            $pedido = $salida->pedido_id ? self::pedidoAbierto($salida->pedido_id) : null;
            Producto::query()->lockForUpdate()->find($produccion->producto_id);

            // Con dos toques seguidos, el segundo ya no encuentra qué borrar: no devuelve el stock dos veces.
            if (! PalletSalida::query()->whereKey($salida->id)->delete()) {
                return;
            }

            if (! $pedido) {
                self::ajustar($produccion, $salida->cajones, "Pallet {$salida->codigo}: se deshizo la salida", $userId);

                return;
            }

            $lote = self::claveDe($produccion);
            $linea = $pedido->items()->get()->first(fn (PedidoItem $it) => self::clave($it) === $lote);

            if ($linea) {
                // Lo que el pallet había agregado de más se va; lo que ya estaba pedido queda.
                $linea->cajones = max(self::escaneado($pedido)[$lote] ?? 0, $linea->cajones - $salida->agregados);
                $linea->cajones > 0 ? $linea->save() : $linea->delete();
            }

            $pedido->syncStock($userId);
        });
    }

    /** El pedido no puede quedar con menos de lo que ya se escaneó, ni de otro lote. Se llama al guardarlo a mano. */
    public static function exigirEscaneado(Pedido $pedido): void
    {
        $quedan = $pedido->items()->get()->groupBy(fn (PedidoItem $it) => self::clave($it))->map(fn ($g) => $g->sum('cajones'));

        foreach (self::escaneado($pedido) as $clave => $cajones) {
            if (($quedan[$clave] ?? 0) < $cajones) {
                $codigo = Producto::query()->whereKey((int) $clave)->value('codigo');

                throw ValidationException::withMessages(['items' => "De {$codigo} ya se escanearon ".number_format($cajones, 0, ',', '.').' '.(Sistema::actual()?->unidadDeConteo() ?? 'cajones').' para este pedido: para bajar la cantidad o cambiar de dónde sale, primero quitá esos pallets en «Escanear».']);
            }
        }
    }

    /**
     * Lo escaneado para un pedido, por "producto-deposito-vencimiento".
     *
     * @return array<string, int>
     */
    private static function escaneado(Pedido $pedido): array
    {
        return PalletSalida::query()->where('pedido_id', $pedido->id)->with('produccion')->get()
            ->groupBy(fn (PalletSalida $s) => self::claveDe($s->produccion))
            ->map(fn ($g) => (int) $g->sum('cajones'))->all();
    }

    private static function clave(PedidoItem $item): string
    {
        return "{$item->producto_id}-{$item->deposito_id}-{$item->vencimiento?->toDateString()}";
    }

    private static function claveDe(StockMovimiento $produccion): string
    {
        return "{$produccion->producto_id}-{$produccion->deposito_id}-{$produccion->vence()}";
    }

    private static function pedidoAbierto(int $id): Pedido
    {
        $pedido = Pedido::query()->lockForUpdate()->findOrFail($id);

        if (! in_array($pedido->estado, Pedido::EN_DEPOSITO, true)) {
            throw ValidationException::withMessages(['codigo' => 'El pedido ya salió del depósito o está cancelado: sus pallets no se cambian.']);
        }

        return $pedido;
    }

    /** Bloquea el producto: dos personas que escanean el mismo pallet a la vez no lo sacan dos veces. */
    private static function exigirRestante(StockMovimiento $produccion, int $orden, ?int $cajones): int
    {
        Producto::query()->lockForUpdate()->find($produccion->producto_id);
        $restante = self::restante($produccion, $orden);
        $unidad = Sistema::actual()?->unidadDeConteo() ?? 'cajones';

        if ($restante < 1 && $ultima = $produccion->salidas()->where('orden', $orden)->latest('id')->first()) {
            $destino = $ultima->pedido_id ? 'está en el pedido #'.str_pad((string) $ultima->pedido_id, 4, '0', STR_PAD_LEFT) : 'se sacó del stock general';

            throw ValidationException::withMessages(['codigo' => "El pallet {$produccion->id}-{$orden} ya salió: {$destino} ({$ultima->created_at->format('d/m H:i')})."]);
        }

        if ($cajones > $restante) {
            throw ValidationException::withMessages(['cajones' => 'En ese pallet quedan '.number_format($restante, 0, ',', '.')." {$unidad}."]);
        }

        return $restante;
    }

    private static function ajustar(StockMovimiento $produccion, int $diferencia, string $motivo, int $userId): StockMovimiento
    {
        $fecha = $produccion->fecha_produccion->toDateString();
        $conLotes = (bool) Sistema::actual()?->vencimientos();
        $antes = $conLotes
            ? Stock::lotes($produccion->deposito_id)->where('producto_id', $produccion->producto_id)->firstWhere('fecha', $fecha)['cajones'] ?? 0
            : Stock::totales()["{$produccion->producto_id}-{$produccion->deposito_id}"] ?? 0;

        return StockMovimiento::create([
            'producto_id' => $produccion->producto_id,
            'deposito_id' => $produccion->deposito_id,
            'fecha_produccion' => $fecha,
            // Con vencimientos, sale de su propio lote y no del más viejo.
            'lote' => $conLotes && $diferencia < 0 ? $fecha : null,
            'cajones' => $diferencia,
            'saldo_anterior' => $antes,
            'tipo' => 'ajuste',
            'motivo' => $motivo,
            'user_id' => $userId,
        ]);
    }
}
