<?php

namespace App\Support;

use App\Models\Insumo;
use App\Models\InsumoMovimiento;
use App\Models\Producto;
use App\Models\StockMovimiento;

/**
 * Alarma de stock mínimo: qué insumos y productos hay que reponer. El mínimo es uno por artículo, así que se compara
 * con lo que hay sumando todos los depósitos.
 */
final class Reposicion
{
    /**
     * Insumos que se terminaron y los que quedan por debajo de su mínimo. Los que nunca se cargaron ni tienen mínimo no
     * avisan: todavía no se controlan.
     *
     * @return list<array{id: int, codigo: string, nombre: string, categoria: string, unidad: string, stock_minimo: float|null, cantidad: float|null, estado: string}>
     */
    public static function insumos(): array
    {
        $saldos = InsumoMovimiento::query()->selectRaw('insumo_id, SUM(cantidad) as cantidad')->groupBy('insumo_id')->pluck('cantidad', 'insumo_id');

        $bajos = Insumo::query()->where('activo', true)->orderBy('id')->get()
            ->map(function (Insumo $i) use ($saldos) {
                $cantidad = isset($saldos[$i->id]) ? round((float) $saldos[$i->id], 2) : null;
                $estado = match (true) {
                    $cantidad === null && $i->stock_minimo === null => null,
                    $cantidad === null || $cantidad <= 0 => 'sin_stock',
                    $i->stock_minimo !== null && $cantidad < $i->stock_minimo => 'bajo',
                    default => null,
                };

                return $estado ? [...$i->only(['id', 'codigo', 'nombre', 'categoria', 'unidad', 'stock_minimo']), 'cantidad' => $cantidad, 'estado' => $estado] : null;
            })
            ->filter()->sortBy(fn ($i) => $i['estado'] === 'sin_stock' ? 0 : 1)->values()->all();

        return array_values($bajos);
    }

    /**
     * Productos por debajo de su mínimo; los que no tienen mínimo cargado no avisan. Las cantidades van en la unidad
     * en la que cuenta el sistema (cajones o unidades), con los pedidos cargados ya descontados.
     *
     * @return list<array{producto_id: int, cajones: int, minimo: int, estado: string}>
     */
    public static function productos(): array
    {
        $saldos = StockMovimiento::query()->selectRaw('producto_id, SUM(cajones) as cajones')->groupBy('producto_id')->pluck('cajones', 'producto_id');

        $bajos = Producto::query()->where('activo', true)->whereNotNull('stock_minimo')->orderBy('orden')->orderBy('codigo')->get()
            ->map(fn (Producto $p) => [
                'producto_id' => $p->id,
                'cajones' => $stock = (int) ($saldos[$p->id] ?? 0),
                'minimo' => $p->cantidad(0, (int) $p->stock_minimo),
                'estado' => $stock <= 0 ? 'sin_stock' : 'bajo',
            ])
            ->filter(fn ($p) => $p['cajones'] < $p['minimo'])
            ->sortBy(fn ($p) => $p['estado'] === 'sin_stock' ? 0 : 1)->values()->all();

        return array_values($bajos);
    }

    /** Cuántos artículos avisan: el número en rojo del menú. */
    public static function total(): int
    {
        return count(self::insumos()) + count(self::productos());
    }
}
