<?php

namespace App\Http\Controllers\Avicola;

use App\Http\Controllers\Controller;
use App\Models\PedidoItem;
use App\Models\StockMovimiento;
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

        return Inertia::render('avicola/reporte', [
            'filtros' => $f,
            'filas' => $this->filas($f),
            'productos' => $this->productos(),
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $f = $this->filtros($request);
        $productos = $this->productos()->keyBy('id');
        $filas = $this->filas($f);

        return response()->streamDownload(function () use ($filas, $productos) {
            $out = fopen('php://output', 'w');
            fputcsv($out, ['Código', 'Producto', 'Stock actual (cajones)', 'Vendido (cajones)', 'Sobrante (cajones)']);
            foreach ($filas as $fila) {
                $p = $productos[$fila['producto_id']];
                fputcsv($out, [$p->codigo, $p->nombre, $fila['stock'], $fila['ventas'], $fila['stock'] - $fila['ventas']]);
            }
            fclose($out);
        }, "reporte-{$f['desde']}-{$f['hasta']}.csv", ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /** @return array{desde: string, hasta: string, producto: int|null} */
    private function filtros(Request $request): array
    {
        $f = $request->validate([
            'desde' => ['nullable', 'date'],
            'hasta' => ['nullable', 'date', 'after_or_equal:desde'],
            'producto' => ['nullable', 'integer'],
        ]);
        $manana = Carbon::tomorrow()->toDateString();

        return ['desde' => $f['desde'] ?? $manana, 'hasta' => $f['hasta'] ?? $manana, 'producto' => $f['producto'] ?? null];
    }

    /** @param array{desde: string, hasta: string, producto: int|null} $f */
    private function filas(array $f): array
    {
        $stock = StockMovimiento::query()->selectRaw('producto_id, SUM(cajones) as total')->groupBy('producto_id')->pluck('total', 'producto_id');
        $ventas = PedidoItem::query()
            ->join('pedidos', 'pedidos.id', '=', 'pedido_items.pedido_id')
            ->where('pedidos.estado', '!=', 'cancelado')
            ->whereBetween('pedidos.fecha_entrega', [$f['desde'], $f['hasta']])
            ->selectRaw('pedido_items.producto_id, SUM(pedido_items.cajones) as total')
            ->groupBy('pedido_items.producto_id')->pluck('total', 'producto_id');

        return $this->productos()
            ->when($f['producto'], fn ($p, $id) => $p->where('id', $id))
            ->map(fn ($p) => ['producto_id' => $p->id, 'stock' => (int) ($stock[$p->id] ?? 0), 'ventas' => (int) ($ventas[$p->id] ?? 0)])
            ->values()->all();
    }
}
