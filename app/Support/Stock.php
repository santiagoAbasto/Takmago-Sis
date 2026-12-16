<?php

namespace App\Support;

use App\Enums\Sistema;
use App\Models\Deposito;
use App\Models\Pedido;
use App\Models\PedidoItem;
use App\Models\Producto;
use App\Models\StockMovimiento;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;

/**
 * Stock de producto terminado, en cajones.
 * Una salida con lote (el pedido eligió el vencimiento) sale de ese lote; las demás (ajustes negativos,
 * pedidos sin vencimiento) consumen primero los lotes más viejos (FIFO). Así cada lote que queda conserva
 * su fecha de producción y se sabe cuántos días lleva en depósito.
 */
final class Stock
{
    /**
     * Lotes con saldo distinto de cero.
     *
     * @return Collection<int, array{producto_id: int, deposito_id: int, fecha: string, vence: string|null, cajones: int}>
     */
    public static function lotes(?int $depositoId = null): Collection
    {
        $vence = fn (string $fecha) => Sistema::actual()?->vencimientos()
            ? Carbon::parse($fecha)->addDays(Sistema::DIAS_VENCIMIENTO)->toDateString()
            : null;

        $base = fn () => StockMovimiento::query()
            ->when($depositoId, fn ($q) => $q->where('deposito_id', $depositoId));

        $entradas = $base()->where('cajones', '>', 0)
            ->selectRaw('producto_id, deposito_id, fecha_produccion, SUM(cajones) as total')
            ->groupBy('producto_id', 'deposito_id', 'fecha_produccion')
            ->orderBy('fecha_produccion')
            ->toBase()->get()
            ->groupBy(fn ($r) => $r->producto_id.'-'.$r->deposito_id);

        $salidas = $base()->where('cajones', '<', 0)
            ->selectRaw('producto_id, deposito_id, lote, -SUM(cajones) as total')
            ->groupBy('producto_id', 'deposito_id', 'lote')
            ->toBase()->get()
            ->groupBy(fn ($r) => $r->producto_id.'-'.$r->deposito_id);

        $lotes = collect();
        $hoy = Carbon::today()->toDateString();

        foreach ($entradas->keys()->merge($salidas->keys())->unique() as $clave) {
            [$productoId, $depositoIdLote] = array_map('intval', explode('-', (string) $clave));

            /** @var array<string, int> $saldos fecha de producción => cajones, del lote más viejo al más nuevo */
            $saldos = [];
            foreach ($entradas[$clave] ?? [] as $entrada) {
                $dia = Carbon::parse($entrada->fecha_produccion)->toDateString();
                $saldos[$dia] = ($saldos[$dia] ?? 0) + (int) $entrada->total;
            }

            // Primero sale de su lote lo que eligió vencimiento; lo que no entra en ese lote y el resto, del más viejo.
            $resta = 0;
            foreach ($salidas[$clave] ?? [] as $salida) {
                $total = (int) $salida->total;
                $lote = $salida->lote ? Carbon::parse($salida->lote)->toDateString() : null;

                if ($lote !== null && isset($saldos[$lote])) {
                    $usa = min($total, max(0, $saldos[$lote]));
                    $saldos[$lote] -= $usa;
                    $total -= $usa;
                }

                $resta += $total;
            }

            foreach ($saldos as $fecha => $cajones) {
                $saldo = $cajones - $resta;
                $resta = max(0, -$saldo);

                if ($saldo > 0) {
                    $lotes->push([
                        'producto_id' => $productoId,
                        'deposito_id' => $depositoIdLote,
                        'fecha' => $fecha,
                        'vence' => $vence($fecha),
                        'cajones' => $saldo,
                    ]);
                }
            }

            // Se despachó más de lo registrado: queda en negativo hasta que se cargue la producción.
            if ($resta > 0) {
                $lotes->push(['producto_id' => $productoId, 'deposito_id' => $depositoIdLote, 'fecha' => $hoy, 'vence' => null, 'cajones' => -$resta]);
            }
        }

        return $lotes;
    }

    /**
     * Cajones reservados por pedidos que todavía no salieron, por "producto-deposito".
     *
     * @return Collection<string, int>
     */
    public static function reservado(?int $exceptoPedidoId = null): Collection
    {
        return PedidoItem::query()
            ->join('pedidos', 'pedidos.id', '=', 'pedido_items.pedido_id')
            ->whereIn('pedidos.estado', Pedido::RESERVAN)
            ->when($exceptoPedidoId, fn ($q) => $q->where('pedidos.id', '!=', $exceptoPedidoId))
            ->selectRaw('pedido_items.producto_id, pedido_items.deposito_id, SUM(pedido_items.cajones) as total')
            ->groupBy('pedido_items.producto_id', 'pedido_items.deposito_id')
            ->toBase()->get()
            ->mapWithKeys(fn ($r) => [$r->producto_id.'-'.$r->deposito_id => (int) $r->total]);
    }

    /**
     * Vencimientos que hay en stock para elegir en un pedido (Avícola), por "producto-deposito", del más viejo
     * al más nuevo. Disponibles = cajones del lote − lo que otros pedidos sin salir eligieron de ese vencimiento.
     *
     * @return array<string, list<array{vence: string, disponibles: int}>>
     */
    public static function vencimientosEnStock(?int $exceptoPedidoId = null): array
    {
        if (! Sistema::actual()?->vencimientos()) {
            return [];
        }

        $reservado = PedidoItem::query()
            ->join('pedidos', 'pedidos.id', '=', 'pedido_items.pedido_id')
            ->whereIn('pedidos.estado', Pedido::RESERVAN)
            ->whereNotNull('pedido_items.vencimiento')
            ->when($exceptoPedidoId, fn ($q) => $q->where('pedidos.id', '!=', $exceptoPedidoId))
            ->selectRaw('pedido_items.producto_id, pedido_items.deposito_id, pedido_items.vencimiento, SUM(pedido_items.cajones) as total')
            ->groupBy('pedido_items.producto_id', 'pedido_items.deposito_id', 'pedido_items.vencimiento')
            ->toBase()->get()
            ->mapWithKeys(fn ($r) => [$r->producto_id.'-'.$r->deposito_id.'|'.Carbon::parse($r->vencimiento)->toDateString() => (int) $r->total]);

        $opciones = [];
        foreach (self::lotes()->where('cajones', '>', 0)->whereNotNull('vence')->sortBy('fecha') as $lote) {
            $clave = $lote['producto_id'].'-'.$lote['deposito_id'];
            $opciones[$clave][] = [
                'vence' => (string) $lote['vence'],
                'disponibles' => $lote['cajones'] - ($reservado[$clave.'|'.$lote['vence']] ?? 0),
            ];
        }

        return $opciones;
    }

    /** Fecha de producción del lote que vence en $vence. */
    public static function loteQueVence(string $vence): string
    {
        return Carbon::parse($vence)->subDays(Sistema::DIAS_VENCIMIENTO)->toDateString();
    }

    /**
     * Como exigir(), pero por lote: frena si el vencimiento elegido no tiene los cajones que se necesitan.
     * Se llama después de exigir(), que ya bloqueó las filas de los productos.
     *
     * @param  array<string, int>  $necesario  cajones por "producto-deposito|vence"
     */
    public static function exigirVencimientos(array $necesario, string $campo, string $motivo): void
    {
        $necesario = array_filter($necesario, fn (int $cajones) => $cajones > 0);

        if (! $necesario) {
            return;
        }

        $hay = self::lotes()->whereNotNull('vence')
            ->mapWithKeys(fn ($l) => [$l['producto_id'].'-'.$l['deposito_id'].'|'.$l['vence'] => $l['cajones']]);
        $codigos = Producto::query()->pluck('codigo', 'id');
        $depositos = Deposito::query()->pluck('nombre', 'id');
        $faltan = [];

        foreach ($necesario as $clave => $cajones) {
            $enLote = (int) ($hay[$clave] ?? 0);

            if ($enLote < $cajones) {
                [$productoDeposito, $vence] = explode('|', $clave);
                [$productoId, $depositoId] = explode('-', $productoDeposito);
                $faltan[] = "{$codigos[$productoId]} en {$depositos[$depositoId]} que vence el ".Carbon::parse($vence)->format('d/m/Y').": hay {$enLote} cajones y se necesitan {$cajones}.";
            }
        }

        if ($faltan) {
            throw ValidationException::withMessages([$campo => $motivo.' '.implode(' ', $faltan)]);
        }
    }

    /**
     * Cajones en depósito por "producto-deposito".
     *
     * @return Collection<string, int>
     */
    public static function totales(?int $depositoId = null): Collection
    {
        return StockMovimiento::query()
            ->when($depositoId, fn ($q) => $q->where('deposito_id', $depositoId))
            ->selectRaw('producto_id, deposito_id, SUM(cajones) as total')
            ->groupBy('producto_id', 'deposito_id')
            ->toBase()->get()
            ->mapWithKeys(fn ($r) => [$r->producto_id.'-'.$r->deposito_id => (int) $r->total]);
    }

    /**
     * Frena la operación si en algún "producto-deposito" no hay los cajones que se necesitan.
     * Bloquea antes las filas de esos productos: dos salidas a la vez no pueden llevarse el mismo stock.
     * Se llama dentro de una transacción.
     *
     * @param  array<string, int>  $necesario  cajones por "producto-deposito"
     */
    public static function exigir(array $necesario, string $campo, string $motivo): void
    {
        $necesario = array_filter($necesario, fn (int $cajones) => $cajones > 0);

        if (! $necesario) {
            return;
        }

        $codigos = Producto::query()->whereIn('id', array_map(fn ($k) => (int) $k, array_keys($necesario)))
            ->lockForUpdate()->pluck('codigo', 'id');
        $depositos = Deposito::query()->pluck('nombre', 'id');
        $totales = self::totales();
        $faltan = [];
        $unidad = Sistema::actual()?->unidadDeConteo() ?? 'cajones';

        foreach ($necesario as $clave => $cajones) {
            $hay = $totales[$clave] ?? 0;

            if ($hay < $cajones) {
                [$productoId, $depositoId] = explode('-', $clave);
                $faltan[] = "{$codigos[$productoId]} en {$depositos[$depositoId]}: hay {$hay} {$unidad} y se necesitan {$cajones}.";
            }
        }

        if ($faltan) {
            throw ValidationException::withMessages([$campo => $motivo.' '.implode(' ', $faltan)]);
        }
    }
}
