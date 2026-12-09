<?php

namespace App\Http\Controllers\Sistema;

use App\Http\Controllers\Controller;
use App\Models\Cliente;
use App\Models\Insumo;
use App\Models\InsumoMovimiento;
use App\Models\Pedido;
use App\Models\PedidoItem;
use App\Models\StockMovimiento;
use App\Support\Stock;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Inertia\Inertia;
use Inertia\Response;

class DashboardController extends Controller
{
    /** Días en depósito a partir de los cuales un lote se marca "por vencer" (ámbar) y "vencido" (rojo, más de 4). */
    public const DIAS_ALERTA = 3;

    public function __invoke(Request $request): Response
    {
        $filtros = $request->validate([
            'deposito' => ['nullable', 'integer'],
            'dep_pedidos' => ['nullable', 'integer'],
            'dep_ventas' => ['nullable', 'integer'],
            'desde' => ['nullable', 'date'],
            'hasta' => ['nullable', 'date'],
            'periodo' => ['nullable', 'in:semana,mes'],
            // "Unidad de negocio" de Artículos vendidos (Recyclamen): el tipo de cliente.
            'tipo_ventas' => ['nullable', 'string', 'max:100'],
        ]);
        $sistema = $this->sistema();

        $hoy = Carbon::today();
        $depositoId = $filtros['deposito'] ?? null;
        $depPedidos = $filtros['dep_pedidos'] ?? null;
        $depVentas = $filtros['dep_ventas'] ?? null;
        $desde = Carbon::parse($filtros['desde'] ?? $hoy->copy()->startOfWeek());
        $hasta = Carbon::parse($filtros['hasta'] ?? $hoy->copy()->endOfWeek());
        $periodo = $filtros['periodo'] ?? 'semana';

        $produccion = fn (Carbon $desdeProd, ?string $turno = null) => StockMovimiento::query()
            ->where('tipo', 'produccion')
            ->where('created_at', '>=', $desdeProd)
            ->when($depositoId, fn ($q) => $q->where('deposito_id', $depositoId))
            ->when($turno, fn ($q) => $q->where('turno', $turno))
            ->selectRaw('producto_id, SUM(cajones) as cajones')
            ->groupBy('producto_id')
            ->get();

        $porVencer = ! $sistema->vencimientos() ? collect() : Stock::lotes($depositoId)
            ->filter(fn ($l) => $l['cajones'] > 0 && Carbon::parse($l['fecha'])->diffInDays($hoy) >= self::DIAS_ALERTA)
            ->groupBy('producto_id')
            ->map(fn ($lotes, $productoId) => [
                'producto_id' => $productoId,
                'desde' => $lotes->min('fecha'),
                'dias' => (int) Carbon::parse($lotes->min('fecha'))->diffInDays($hoy),
                'cajones' => $lotes->sum('cajones'),
            ])
            ->sortByDesc('dias')
            ->values();

        $items = fn (Carbon $d, Carbon $h, ?int $deposito) => PedidoItem::query()
            ->join('pedidos', 'pedidos.id', '=', 'pedido_items.pedido_id')
            ->where('pedidos.estado', '!=', 'cancelado')
            ->whereBetween('pedidos.fecha_entrega', [$d->toDateString(), $h->toDateString()])
            ->when($deposito, fn ($q) => $q->where('pedido_items.deposito_id', $deposito));

        $clientes = $items($desde, $hasta, $depPedidos)
            ->join('clientes', 'clientes.id', '=', 'pedidos.cliente_id')
            ->selectRaw('clientes.id, clientes.nombre, clientes.tipo, COUNT(DISTINCT pedidos.id) as pedidos, SUM(pedido_items.cajones) as cajones')
            ->groupBy('clientes.id', 'clientes.nombre', 'clientes.tipo')
            ->orderByDesc('cajones')
            ->get();

        [$desdeVentas, $hastaVentas] = $periodo === 'mes'
            ? [$hoy->copy()->startOfMonth(), $hoy->copy()->endOfMonth()]
            : [$hoy->copy()->startOfWeek(), $hoy->copy()->endOfWeek()];

        $tipoVentas = $filtros['tipo_ventas'] ?? null;
        $vendidos = $items($desdeVentas, $hastaVentas, $depVentas)
            ->when($tipoVentas, fn ($q, $tipo) => $q->whereIn('pedidos.cliente_id', Cliente::query()->where('tipo', $tipo)->select('id')))
            ->selectRaw('pedido_items.producto_id, SUM(pedido_items.cajones) as cajones, COUNT(DISTINCT pedidos.id) as pedidos')
            ->groupBy('pedido_items.producto_id')
            ->orderByDesc('cajones')
            ->get();

        return Inertia::render("{$sistema->value}/dashboard", [
            'filtros' => [
                'deposito' => $depositoId,
                'dep_pedidos' => $depPedidos,
                'dep_ventas' => $depVentas,
                'desde' => $desde->toDateString(),
                'hasta' => $hasta->toDateString(),
                'periodo' => $periodo,
                'tipo_ventas' => $tipoVentas,
            ],
            'hoy' => $hoy->toDateString(),
            'actualizado' => now()->format('H:i'),
            'productos' => $this->productos(),
            'depositos' => $this->depositos(),
            'produccion' => [
                ...collect($sistema->turnos())->mapWithKeys(fn ($_, $turno) => [$turno => $produccion($hoy, $turno)]),
                'hoy' => $produccion($hoy),
                'semana' => $produccion($hoy->copy()->startOfWeek()),
            ],
            'porVencer' => $porVencer,
            'insumosBajos' => $sistema->vencimientos() ? [] : $this->insumosBajos($depositoId),
            'tiposCliente' => Cliente::query()->whereNotNull('tipo')->distinct()->orderBy('tipo')->pluck('tipo'),
            'clientes' => $clientes,
            'vendidos' => [
                'desde' => $desdeVentas->toDateString(),
                'hasta' => $hastaVentas->toDateString(),
                'pedidos' => Pedido::query()->where('estado', '!=', 'cancelado')
                    ->whereBetween('fecha_entrega', [$desdeVentas->toDateString(), $hastaVentas->toDateString()])
                    ->when($depVentas, fn ($q) => $q->whereHas('items', fn ($i) => $i->where('deposito_id', $depVentas)))
                    ->when($tipoVentas, fn ($q, $tipo) => $q->whereHas('cliente', fn ($c) => $c->where('tipo', $tipo)))
                    ->count(),
                'items' => $vendidos,
            ],
        ]);
    }

    /**
     * Insumos que hay que reponer: sin stock (o nunca cargados) y los que quedan por debajo de su mínimo.
     *
     * @return list<array{id: int, codigo: string, nombre: string, categoria: string, unidad: string, cantidad: float|null, estado: string}>
     */
    private function insumosBajos(?int $depositoId): array
    {
        $saldos = InsumoMovimiento::query()
            ->when($depositoId, fn ($q) => $q->where('deposito_id', $depositoId))
            ->selectRaw('insumo_id, SUM(cantidad) as cantidad')->groupBy('insumo_id')
            ->pluck('cantidad', 'insumo_id');

        $bajos = Insumo::query()->where('activo', true)->orderBy('id')->get()
            ->map(function (Insumo $i) use ($saldos) {
                $cantidad = isset($saldos[$i->id]) ? round((float) $saldos[$i->id], 2) : null;
                $estado = match (true) {
                    $cantidad === null || $cantidad <= 0 => 'sin_stock',
                    $i->stock_minimo !== null && $cantidad < $i->stock_minimo => 'bajo',
                    default => null,
                };

                return $estado ? [...$i->only(['id', 'codigo', 'nombre', 'categoria', 'unidad']), 'cantidad' => $cantidad, 'estado' => $estado] : null;
            })
            ->filter()->sortBy(fn ($i) => $i['estado'] === 'sin_stock' ? 0 : 1)->values()->all();

        return array_values($bajos);
    }
}
