<?php

namespace App\Support;

use App\Enums\Sistema;
use App\Models\InsumoMovimiento;
use App\Models\StockMovimiento;
use Illuminate\Support\Carbon;

/** Ajustes manuales de stock, de producto terminado e insumos: quién, cuándo, de cuánto a cuánto y por qué. */
final class Ajustes
{
    /**
     * Los de un período (ambos días incluidos), del más nuevo al más viejo. `antes` y `motivo` son null en los
     * anteriores al 27/12/2026, que no los guardaban; `usuario` es null en los que hizo el sistema.
     *
     * @return list<array{clave: string, fecha: string, tipo: string, articulo: string, codigo: string, nombre: string, producto: array<string, mixed>|null, unidad: string|null, deposito: string, lote: string|null, antes: float|int|null, cambio: float|int, motivo: string|null, usuario: string|null}>
     */
    public static function entre(Carbon $desde, Carbon $hasta, ?int $productoId = null): array
    {
        $rango = [$desde->copy()->startOfDay(), $hasta->copy()->endOfDay()];
        $conLotes = (bool) Sistema::actual()?->vencimientos();

        $productos = StockMovimiento::query()->where('tipo', 'ajuste')->whereBetween('created_at', $rango)
            ->when($productoId, fn ($q, $id) => $q->where('producto_id', $id))
            ->with(['producto', 'deposito:id,nombre', 'user:id,name'])->get()
            ->map(fn (StockMovimiento $m) => [
                'clave' => "p{$m->id}",
                'fecha' => $m->created_at->toIso8601String(),
                'tipo' => 'producto',
                'articulo' => "p{$m->producto_id}",
                'codigo' => $m->producto->codigo,
                'nombre' => $m->producto->nombre,
                'producto' => $m->producto->only(['codigo', 'categoria', 'medida', 'cajones_por_pallet', 'maples_por_cajon']),
                'unidad' => null,
                'deposito' => $m->deposito->nombre,
                'lote' => $conLotes ? $m->fecha_produccion->toDateString() : null,
                'antes' => $m->saldo_anterior,
                'cambio' => $m->cajones,
                'motivo' => $m->motivo,
                'usuario' => $m->user?->name,
            ]);

        $insumos = $productoId ? collect() : InsumoMovimiento::query()->where('tipo', 'ajuste')->whereBetween('created_at', $rango)
            ->with(['insumo', 'deposito:id,nombre', 'user:id,name'])->get()
            ->map(fn (InsumoMovimiento $m) => [
                'clave' => "i{$m->id}",
                'fecha' => $m->created_at->toIso8601String(),
                'tipo' => 'insumo',
                'articulo' => "i{$m->insumo_id}",
                'codigo' => $m->insumo->codigo,
                'nombre' => $m->insumo->nombre,
                'producto' => null,
                'unidad' => $m->insumo->unidad,
                'deposito' => $m->deposito->nombre,
                'lote' => null,
                'antes' => $m->saldo_anterior,
                'cambio' => $m->cantidad,
                'motivo' => $m->motivo,
                'usuario' => $m->user?->name,
            ]);

        return array_values($productos->toBase()->merge($insumos)->sortByDesc('fecha')->all());
    }
}
