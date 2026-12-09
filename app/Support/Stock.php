<?php

namespace App\Support;

use App\Models\Pedido;
use App\Models\PedidoItem;
use App\Models\StockMovimiento;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * Stock de producto terminado, en cajones.
 * Las salidas (pedidos despachados, ajustes negativos) consumen primero los lotes más viejos (FIFO),
 * así cada lote que queda conserva su fecha de producción y se sabe cuántos días lleva en depósito.
 */
final class Stock
{
    /**
     * Lotes con saldo distinto de cero.
     *
     * @return Collection<int, array{producto_id: int, deposito_id: int, fecha: string, cajones: int}>
     */
    public static function lotes(?int $depositoId = null): Collection
    {
        $base = fn () => StockMovimiento::query()
            ->when($depositoId, fn ($q) => $q->where('deposito_id', $depositoId));

        $entradas = $base()->where('cajones', '>', 0)
            ->selectRaw('producto_id, deposito_id, fecha_produccion, SUM(cajones) as total')
            ->groupBy('producto_id', 'deposito_id', 'fecha_produccion')
            ->orderBy('fecha_produccion')
            ->get()
            ->groupBy(fn ($r) => $r->producto_id.'-'.$r->deposito_id);

        $salidas = $base()->where('cajones', '<', 0)
            ->selectRaw('producto_id, deposito_id, -SUM(cajones) as total')
            ->groupBy('producto_id', 'deposito_id')
            ->get()
            ->keyBy(fn ($r) => $r->producto_id.'-'.$r->deposito_id);

        $lotes = collect();
        $hoy = Carbon::today()->toDateString();

        foreach ($entradas->keys()->merge($salidas->keys())->unique() as $clave) {
            [$productoId, $depositoIdLote] = array_map('intval', explode('-', $clave));
            $resta = (int) ($salidas[$clave]->total ?? 0);

            foreach ($entradas[$clave] ?? [] as $entrada) {
                $saldo = (int) $entrada->total - $resta;
                $resta = max(0, -$saldo);

                if ($saldo > 0) {
                    $lotes->push([
                        'producto_id' => $productoId,
                        'deposito_id' => $depositoIdLote,
                        'fecha' => Carbon::parse($entrada->fecha_produccion)->toDateString(),
                        'cajones' => $saldo,
                    ]);
                }
            }

            // Se despachó más de lo registrado: queda en negativo hasta que se cargue la producción.
            if ($resta > 0) {
                $lotes->push(['producto_id' => $productoId, 'deposito_id' => $depositoIdLote, 'fecha' => $hoy, 'cajones' => -$resta]);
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
            ->get()
            ->mapWithKeys(fn ($r) => [$r->producto_id.'-'.$r->deposito_id => (int) $r->total]);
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
            ->get()
            ->mapWithKeys(fn ($r) => [$r->producto_id.'-'.$r->deposito_id => (int) $r->total]);
    }
}
