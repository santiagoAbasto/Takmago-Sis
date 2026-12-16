<?php

namespace App\Support;

use App\Enums\Sistema;
use App\Models\Deposito;
use App\Models\Pedido;
use App\Models\Producto;
use App\Models\StockMovimiento;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;

/**
 * Stock de producto terminado, en cajones.
 * Los pedidos descuentan desde que se cargan, aunque no alcance (ver faltantes()).
 * Una salida con lote (el pedido eligió el vencimiento) sale de ese lote; las demás (ajustes negativos,
 * pedidos sin vencimiento) y lo que no entra en el lote elegido consumen primero los lotes más viejos (FIFO).
 * Así cada lote que queda conserva su fecha de producción y se sabe cuántos días lleva en depósito.
 * Con $exceptoPedido se calcula como si ese pedido no hubiera descontado: lo que tiene disponible al editarlo.
 */
final class Stock
{
    /**
     * Lotes con saldo distinto de cero.
     *
     * @return Collection<int, array{producto_id: int, deposito_id: int, fecha: string, vence: string|null, cajones: int}>
     */
    public static function lotes(?int $depositoId = null, ?int $exceptoPedido = null): Collection
    {
        $vence = fn (string $fecha) => Sistema::actual()?->vencimientos()
            ? Carbon::parse($fecha)->addDays(Sistema::DIAS_VENCIMIENTO)->toDateString()
            : null;

        $base = fn () => self::movimientos($depositoId, $exceptoPedido);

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
     * Vencimientos que hay en stock para elegir en un pedido (Avícola), por "producto-deposito", del más viejo
     * al más nuevo. Como los pedidos descuentan al cargarse, los lotes ya tienen restado lo que eligieron los
     * demás; con $exceptoPedidoId se suma lo de ese pedido, para editarlo.
     *
     * @return array<string, list<array{vence: string, disponibles: int}>>
     */
    public static function vencimientosEnStock(?int $exceptoPedidoId = null): array
    {
        if (! Sistema::actual()?->vencimientos()) {
            return [];
        }

        $opciones = [];
        foreach (self::lotes(exceptoPedido: $exceptoPedidoId)->where('cajones', '>', 0)->whereNotNull('vence')->sortBy('fecha') as $lote) {
            $opciones[$lote['producto_id'].'-'.$lote['deposito_id']][] = [
                'vence' => (string) $lote['vence'],
                'disponibles' => $lote['cajones'],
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
     * Cajones en depósito por "producto-deposito" (sin contar lo que descontó $exceptoPedido).
     *
     * @return Collection<string, int>
     */
    public static function totales(?int $depositoId = null, ?int $exceptoPedido = null): Collection
    {
        return self::movimientos($depositoId, $exceptoPedido)
            ->selectRaw('producto_id, deposito_id, SUM(cajones) as total')
            ->groupBy('producto_id', 'deposito_id')
            ->toBase()->get()
            ->mapWithKeys(fn ($r) => [$r->producto_id.'-'.$r->deposito_id => (int) $r->total]);
    }

    /**
     * Pedidos cargados sin stock suficiente: cuánto le falta a cada uno, por "producto-deposito".
     * Los pedidos descuentan al cargarse aunque no alcance; el saldo negativo de cada producto se le adjudica
     * a los pedidos más nuevos que siguen en el depósito, porque los anteriores ya se llevaron lo que había.
     *
     * @return array<int, array<string, int>> pedido_id => ["producto-deposito" => cajones que faltan]
     */
    public static function faltantes(): array
    {
        $deficit = self::totales()->filter(fn (int $total) => $total < 0)->map(fn (int $total) => -$total)->all();

        if (! $deficit) {
            return [];
        }

        $faltan = [];
        $salidas = StockMovimiento::query()->where('tipo', 'pedido')->where('cajones', '<', 0)
            ->whereHas('pedido', fn ($q) => $q->whereIn('estado', Pedido::EN_DEPOSITO))
            ->orderByDesc('pedido_id')
            ->get(['pedido_id', 'producto_id', 'deposito_id', 'cajones']);

        foreach ($salidas as $salida) {
            $clave = $salida->producto_id.'-'.$salida->deposito_id;
            $toma = min($deficit[$clave] ?? 0, -$salida->cajones);

            if ($toma > 0) {
                $deficit[$clave] -= $toma;
                $faltan[(int) $salida->pedido_id][$clave] = ($faltan[(int) $salida->pedido_id][$clave] ?? 0) + $toma;
            }
        }

        return $faltan;
    }

    /**
     * "faltan 20 cajones de B1 en Cyclamen; faltan 5 de C2 en La Taba".
     *
     * @param  array<string, int>  $faltan  "producto-deposito" => cajones
     */
    public static function textoFaltantes(array $faltan): string
    {
        $codigos = Producto::query()->whereIn('id', array_map(fn ($k) => (int) $k, array_keys($faltan)))->pluck('codigo', 'id');
        $depositos = Deposito::query()->pluck('nombre', 'id');
        $unidad = Sistema::actual()?->unidadDeConteo() ?? 'cajones';
        $partes = [];

        foreach ($faltan as $clave => $cajones) {
            [$productoId, $depositoId] = array_map('intval', explode('-', $clave));
            $partes[] = 'faltan '.number_format($cajones, 0, ',', '.')." {$unidad} de {$codigos[$productoId]}"
                .(Sistema::actual()?->multiDeposito() === false ? '' : " en {$depositos[$depositoId]}");
        }

        return implode('; ', $partes);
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

    /** @return Builder<StockMovimiento> */
    private static function movimientos(?int $depositoId, ?int $exceptoPedido): Builder
    {
        return StockMovimiento::query()
            ->when($depositoId, fn ($q) => $q->where('deposito_id', $depositoId))
            ->when($exceptoPedido, fn ($q) => $q->where(fn ($w) => $w->whereNull('pedido_id')->orWhere('pedido_id', '!=', $exceptoPedido)));
    }
}
