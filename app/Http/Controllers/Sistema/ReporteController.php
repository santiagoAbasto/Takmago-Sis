<?php

namespace App\Http\Controllers\Sistema;

use App\Http\Controllers\Controller;
use App\Models\Pedido;
use App\Models\PedidoItem;
use App\Models\StockMovimiento;
use App\Support\Ajustes;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** Stock de hoy contra lo vendido para el período: sirve para decidir precios de lo que vence rápido. */
class ReporteController extends Controller
{
    public function index(Request $request): Response
    {
        $f = $this->filtros($request);

        $manana = Carbon::tomorrow()->toDateString();
        $pedidos = fn (string $desde, string $hasta) => Pedido::query()->where('estado', '!=', 'cancelado')
            ->whereBetween('fecha_entrega', [$desde, $hasta])
            ->when($f['producto'], fn ($q, $id) => $q->whereHas('items', fn ($i) => $i->where('producto_id', $id)))
            ->count();
        $filas = $this->filas($f);

        return Inertia::render('sistema/reporte', [
            'filtros' => $f,
            'filas' => $filas,
            'productos' => $this->productos(),
            'manana' => $manana,
            // Resultados generales del período, en la unidad de conteo (el frontend lo pasa a pallets/paquetes/unidades).
            'resumen' => [
                'vendido' => array_sum(array_column($filas, 'ventas')),
                'pedidos' => $pedidos($f['desde'], $f['hasta']),
                'producido' => (int) StockMovimiento::query()->where('tipo', 'produccion')
                    ->whereBetween('created_at', [Carbon::parse($f['desde'])->startOfDay(), Carbon::parse($f['hasta'])->endOfDay()])
                    ->when($f['producto'], fn ($q, $id) => $q->where('producto_id', $id))->sum('cajones'),
                'stock' => array_sum(array_column($filas, 'stock')),
                'manana' => array_sum(array_column($filas, 'manana')),
                'pedidosManana' => $pedidos($manana, $manana),
            ],
            'ajustes' => $request->user()->puede('ajustes') ? $this->ajustes($f) : null,
        ]);
    }

    /**
     * Ajustes manuales del período. El reporte abre en mañana, que todavía no tiene: ahí van los últimos 30 días.
     *
     * @param  array{desde: string, hasta: string, producto: int|null, vista: string}  $f
     * @return array{desde: string, hasta: string, filas: list<array<string, mixed>>}
     */
    private function ajustes(array $f): array
    {
        $hasta = Carbon::parse($f['hasta'])->min(Carbon::today());
        $desde = Carbon::parse($f['desde']);
        $desde = $desde->gt($hasta) ? $hasta->copy()->subDays(29) : $desde;

        return ['desde' => $desde->toDateString(), 'hasta' => $hasta->toDateString(), 'filas' => Ajustes::entre($desde, $hasta, $f['producto'])];
    }

    public function export(Request $request): StreamedResponse
    {
        $f = $this->filtros($request);
        $productos = $this->productos()->keyBy('id');
        $filas = $this->filas($f);

        return $this->csv("reporte-{$f['desde']}-{$f['hasta']}.csv",
            $this->encabezado(),
            array_map(fn ($fila) => [$productos[$fila['producto_id']]->codigo, $productos[$fila['producto_id']]->nombre,
                $fila['stock'], $fila['ventas'], $fila['stock'] - $fila['ventas'], $fila['manana']], $filas));
    }

    /** @return list<string> */
    private function encabezado(): array
    {
        $u = $this->sistema()->unidadDeConteo();

        return ['Código', 'Producto', "Stock actual ({$u})", "Vendido ({$u})", "Sobrante ({$u})", "Ventas de mañana ({$u})"];
    }

    /** @return array{desde: string, hasta: string, producto: int|null, vista: string} */
    private function filtros(Request $request): array
    {
        $f = $request->validate([
            'desde' => ['nullable', 'date'],
            'hasta' => ['nullable', 'date', 'after_or_equal:desde'],
            'producto' => ['nullable', 'integer'],
            // Diaria: el stock contra lo vendido para mañana. Mensual: contra lo vendido en el período.
            'vista' => ['nullable', 'in:diaria,mensual'],
        ]);
        $manana = Carbon::tomorrow()->toDateString();

        return ['desde' => $f['desde'] ?? $manana, 'hasta' => $f['hasta'] ?? $manana, 'producto' => $f['producto'] ?? null, 'vista' => $f['vista'] ?? 'diaria'];
    }

    /**
     * @param  array{desde: string, hasta: string, producto: int|null, vista: string}  $f
     * @return array<int, array{producto_id: int, stock: int, ventas: int, manana: int}>
     */
    private function filas(array $f): array
    {
        $stock = StockMovimiento::query()->selectRaw('producto_id, SUM(cajones) as total')->groupBy('producto_id')->pluck('total', 'producto_id');
        $vendido = fn (string $desde, string $hasta) => PedidoItem::query()
            ->join('pedidos', 'pedidos.id', '=', 'pedido_items.pedido_id')
            ->where('pedidos.estado', '!=', 'cancelado')
            ->whereBetween('pedidos.fecha_entrega', [$desde, $hasta])
            ->selectRaw('pedido_items.producto_id, SUM(pedido_items.cajones) as total')
            ->groupBy('pedido_items.producto_id')->pluck('total', 'producto_id');
        $ventas = $vendido($f['desde'], $f['hasta']);
        $manana = $vendido(Carbon::tomorrow()->toDateString(), Carbon::tomorrow()->toDateString());

        return $this->productos()
            ->when($f['producto'], fn ($p, $id) => $p->where('id', $id))
            ->map(fn ($p) => ['producto_id' => $p->id, 'stock' => (int) ($stock[$p->id] ?? 0), 'ventas' => (int) ($ventas[$p->id] ?? 0), 'manana' => (int) ($manana[$p->id] ?? 0)])
            ->values()->all();
    }
}
