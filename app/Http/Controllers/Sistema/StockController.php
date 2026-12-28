<?php

namespace App\Http\Controllers\Sistema;

use App\Http\Controllers\Controller;
use App\Models\Insumo;
use App\Models\InsumoMovimiento;
use App\Models\Producto;
use App\Models\StockMovimiento;
use App\Support\Stock;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class StockController extends Controller
{
    public function index(Request $request): Response
    {
        $depositoId = $request->integer('deposito') ?: null;
        $lotes = Stock::lotes();

        $ultimos = StockMovimiento::query()
            ->whereIn('id', StockMovimiento::query()
                ->when($depositoId, fn ($q) => $q->where('deposito_id', $depositoId))
                ->selectRaw('MAX(id)')->groupBy('producto_id'))
            ->with(['user:id,name', 'pedido.cliente:id,nombre'])
            ->get()
            ->map(fn ($m) => [
                'producto_id' => $m->producto_id,
                'fecha' => $m->created_at->toIso8601String(),
                'tipo' => $m->tipo,
                'detalle' => $m->tipo === 'pedido' ? $m->pedido?->cliente?->nombre : $m->user?->name,
            ]);

        return Inertia::render('sistema/stock/index', [
            'deposito' => $depositoId,
            'tabs' => $this->depositos()->map(fn ($d) => [
                'id' => $d->id, 'nombre' => $d->nombre,
                'total' => $lotes->where('deposito_id', $d->id)->where('cajones', '>', 0)->pluck('producto_id')->unique()->count(),
            ]),
            'lotes' => ($depositoId ? $lotes->where('deposito_id', $depositoId) : $lotes)->values(),
            'ultimos' => $ultimos,
            'productos' => $this->productos(),
            'insumos' => Insumo::query()->where('activo', true)->count(),
            'actualizado' => now()->format('H:i'),
        ]);
    }

    /**
     * "Editar stock": se carga lo que hay de verdad y se registra la diferencia como ajuste manual.
     * Avícola manda la cantidad de cada lote (fecha de producción): la diferencia entra o sale de ese lote, así su
     * vencimiento sigue bien para elegirlo en los pedidos. Sin lotes (Recyclamen) llega el total del depósito.
     */
    public function ajustar(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'producto_id' => ['required', $this->existe('productos')],
            'deposito_id' => ['required', $this->existe('depositos')],
            'cajones' => ['required_without:lotes', 'integer', 'min:0', 'max:1000000'],
            'lotes' => ['sometimes', 'array', 'min:1'],
            'lotes.*.fecha' => ['nullable', 'date', 'distinct'],
            'lotes.*.cajones' => ['required', 'integer', 'min:0', 'max:1000000'],
            'motivo' => ['required', 'string', 'max:500'],
        ], ['motivo.required' => 'Contá por qué ajustás el stock.']);

        DB::transaction(function () use ($data, $request) {
            // Se bloquea el producto: un despacho al mismo tiempo no puede cambiar el saldo entre la lectura y el ajuste.
            Producto::query()->lockForUpdate()->find($data['producto_id']);
            $ajuste = fn (string $fecha, int $antes, int $diferencia, ?string $lote = null) => StockMovimiento::create([
                'producto_id' => $data['producto_id'],
                'deposito_id' => $data['deposito_id'],
                'fecha_produccion' => $fecha,
                'lote' => $lote,
                'cajones' => $diferencia,
                'saldo_anterior' => $antes,
                'tipo' => 'ajuste',
                'motivo' => $data['motivo'],
                'user_id' => $request->user()->id,
            ]);
            $hoy = Carbon::today()->toDateString();

            if (! isset($data['lotes'])) {
                $actual = (int) StockMovimiento::query()->where('producto_id', $data['producto_id'])->where('deposito_id', $data['deposito_id'])->sum('cajones');
                if ($diferencia = $data['cajones'] - $actual) {
                    $ajuste($hoy, $actual, $diferencia);
                }

                return;
            }

            // Lo que hay en cada lote; el faltante (despachado de más) figura como un lote de hoy en negativo.
            $actuales = Stock::lotes((int) $data['deposito_id'])->where('producto_id', (int) $data['producto_id'])->pluck('cajones', 'fecha');

            foreach ($data['lotes'] as $i => $lote) {
                // Sin fecha: lote nuevo de hoy (el producto no tenía stock en el depósito).
                $fecha = isset($lote['fecha']) ? Carbon::parse($lote['fecha'])->toDateString() : $hoy;

                if ($fecha !== $hoy && ! $actuales->has($fecha)) {
                    throw ValidationException::withMessages(["lotes.$i.cajones" => 'El lote del '.Carbon::parse($fecha)->format('d/m').' ya no está en stock: volvé a abrir la edición.']);
                }

                $actual = (int) ($actuales[$fecha] ?? 0);

                if ($diferencia = $lote['cajones'] - $actual) {
                    // Lo que sobra entra a ese lote; lo que falta sale de ese lote y no del más viejo.
                    $ajuste($fecha, $actual, $diferencia, $diferencia < 0 ? $fecha : null);
                }
            }
        });
        $this->toast('Stock actualizado.');

        return back();
    }

    public function insumos(Request $request): Response
    {
        $depositoId = $request->integer('deposito') ?: null;

        $saldos = InsumoMovimiento::query()
            ->selectRaw('insumo_id, deposito_id, SUM(cantidad) as cantidad, MAX(id) as ultimo_id')
            ->groupBy('insumo_id', 'deposito_id')->get();

        $ultimos = InsumoMovimiento::query()
            ->whereIn('id', $saldos->when($depositoId, fn ($s) => $s->where('deposito_id', $depositoId))
                ->groupBy('insumo_id')->map(fn ($g) => $g->max('ultimo_id'))->values())
            ->with('user:id,name')->get()
            ->map(fn ($m) => ['insumo_id' => $m->insumo_id, 'fecha' => $m->created_at->toIso8601String(), 'tipo' => $m->tipo, 'detalle' => match (true) {
                $m->stock_movimiento_id !== null => 'Automático · producción',
                default => $m->user?->name,
            }]);

        return Inertia::render('sistema/stock/insumos', [
            'deposito' => $depositoId,
            'tabs' => $this->depositos()->map(fn ($d) => [
                'id' => $d->id, 'nombre' => $d->nombre,
                'total' => $saldos->where('deposito_id', $d->id)->where('cantidad', '!=', 0)->count(),
            ]),
            'insumos' => Insumo::query()->where('activo', true)->orderBy('id')->get(['id', 'codigo', 'nombre', 'descripcion', 'categoria', 'unidad', 'stock_minimo']),
            'categorias' => $this->sistema()->categoriasInsumo(),
            'saldos' => $saldos->when($depositoId, fn ($s) => $s->where('deposito_id', $depositoId))
                ->groupBy('insumo_id')->map(fn ($g) => round($g->sum('cantidad'), 2)),
            // Saldo de cada insumo en cada depósito: "Editar stock" desde "Todos" elige el depósito en la fila.
            'porDeposito' => $saldos->map(fn ($s) => ['insumo_id' => $s->insumo_id, 'deposito_id' => $s->deposito_id, 'cantidad' => round((float) $s->cantidad, 2)])->values(),
            'ultimos' => $ultimos,
            'productos' => $this->productos()->count(),
        ]);
    }

    public function ajustarInsumo(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'insumo_id' => ['required', $this->existe('insumos')],
            'deposito_id' => ['required', $this->existe('depositos')],
            'cantidad' => ['required', 'numeric', 'min:0', 'max:1000000'],
            'motivo' => ['required', 'string', 'max:500'],
        ], ['motivo.required' => 'Contá por qué ajustás el stock.']);

        DB::transaction(function () use ($data, $request) {
            Insumo::query()->lockForUpdate()->find($data['insumo_id']);
            $actual = (float) InsumoMovimiento::query()->where('insumo_id', $data['insumo_id'])->where('deposito_id', $data['deposito_id'])->sum('cantidad');

            if (round($diferencia = $data['cantidad'] - $actual, 2) != 0) {
                InsumoMovimiento::create([
                    'insumo_id' => $data['insumo_id'], 'deposito_id' => $data['deposito_id'],
                    'cantidad' => $diferencia, 'saldo_anterior' => $actual, 'tipo' => 'ajuste',
                    'motivo' => $data['motivo'], 'user_id' => $request->user()->id,
                ]);
            }
        });
        $this->toast('Stock de insumo actualizado.');

        return back();
    }
}
