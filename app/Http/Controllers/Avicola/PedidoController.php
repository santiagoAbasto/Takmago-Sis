<?php

namespace App\Http\Controllers\Avicola;

use App\Http\Controllers\Controller;
use App\Models\Cliente;
use App\Models\Pedido;
use App\Models\PedidoItem;
use App\Models\User;
use App\Support\Stock;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class PedidoController extends Controller
{
    public function index(Request $request): Response
    {
        $f = $request->validate([
            'deposito' => ['nullable', 'integer'],
            'q' => ['nullable', 'string', 'max:100'],
            'dias' => ['nullable', 'in:7,30,90,todos'],
            'cliente' => ['nullable', 'integer'],
            'vendedor' => ['nullable', 'integer'],
        ]);
        $dias = $f['dias'] ?? '7';

        $base = Pedido::query()
            ->when($dias !== 'todos', fn ($q) => $q->where('fecha', '>=', Carbon::today()->subDays((int) $dias - 1)))
            ->when($f['q'] ?? null, function ($q, $texto) {
                $numero = (int) ltrim($texto, '#0');
                $q->where(fn ($w) => $w->whereHas('cliente', fn ($c) => $c->where('nombre', 'like', "%{$texto}%"))
                    ->when($numero, fn ($w) => $w->orWhere('id', $numero)));
            })
            ->when($f['cliente'] ?? null, fn ($q, $id) => $q->where('cliente_id', $id))
            ->when($f['vendedor'] ?? null, fn ($q, $id) => $q->where('vendedor_id', $id));

        $tabs = $this->depositos()->map(fn ($d) => [
            'id' => $d->id,
            'nombre' => $d->nombre,
            'total' => (clone $base)->whereHas('items', fn ($i) => $i->where('deposito_id', $d->id))->count(),
        ]);

        $filtrado = (clone $base)->when($f['deposito'] ?? null, fn ($q, $id) => $q->whereHas('items', fn ($i) => $i->where('deposito_id', $id)));

        $pedidos = (clone $filtrado)
            ->with(['cliente:id,nombre,tipo', 'vendedor:id,name', 'items:id,pedido_id,producto_id,cajones'])
            ->latest('fecha')->latest('id')
            ->paginate(10)->withQueryString();

        $totales = PedidoItem::query()
            ->whereIn('pedido_id', (clone $filtrado)->where('estado', '!=', 'cancelado')->select('id'))
            ->selectRaw('producto_id, SUM(cajones) as cajones')->groupBy('producto_id')->get();

        return Inertia::render('avicola/pedidos/index', [
            'filtros' => [...$f, 'dias' => $dias],
            'tabs' => $tabs,
            'totalPedidos' => (clone $base)->count(),
            'pedidos' => $pedidos,
            'totales' => $totales,
            'productos' => $this->productos(),
            'clientes' => Cliente::query()->orderBy('nombre')->get(['id', 'nombre']),
            'vendedores' => $this->vendedores(),
            'choferes' => $this->choferes(),
            'estados' => Pedido::ESTADOS,
        ]);
    }

    public function create(): Response
    {
        return $this->form(null);
    }

    public function edit(Pedido $pedido): Response
    {
        return $this->form($pedido->load(['items', 'creador:id,name']));
    }

    public function store(Request $request): RedirectResponse
    {
        $pedido = $this->guardar(new Pedido(['created_by' => $request->user()->id]), $request);
        $this->toast('Pedido #'.str_pad((string) $pedido->id, 4, '0', STR_PAD_LEFT).' creado.');

        return to_route('avicola.pedidos.edit', $pedido);
    }

    public function update(Request $request, Pedido $pedido): RedirectResponse
    {
        $this->guardar($pedido, $request);
        $this->toast('Cambios guardados.');

        return back();
    }

    public function destroy(Pedido $pedido): RedirectResponse
    {
        $pedido->delete();
        $this->toast('Pedido eliminado.');

        return to_route('avicola.pedidos.index');
    }

    public function chofer(Request $request, Pedido $pedido): RedirectResponse
    {
        $data = $request->validate(['chofer_id' => ['nullable', Rule::exists('users', 'id')]]);
        $pedido->update($data);

        return back();
    }

    private function guardar(Pedido $pedido, Request $request): Pedido
    {
        $data = $request->validate([
            'cliente_id' => ['required', Rule::exists('clientes', 'id')],
            'vendedor_id' => ['required', Rule::exists('users', 'id')],
            'chofer_id' => ['nullable', Rule::exists('users', 'id')],
            'camion' => ['nullable', 'string', 'max:20'],
            'estado' => ['required', Rule::in(array_keys(Pedido::ESTADOS))],
            'fecha' => ['required', 'date'],
            'fecha_entrega' => ['required', 'date'],
            'lugar_entrega' => ['nullable', 'string', 'max:255'],
            'observaciones' => ['nullable', 'string', 'max:2000'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.producto_id' => ['required', Rule::exists('productos', 'id')],
            'items.*.deposito_id' => ['required', Rule::exists('depositos', 'id')],
            'items.*.cajones' => ['required', 'integer', 'min:1', 'max:100000'],
            'items.*.vencimiento' => ['nullable', 'date'],
        ], [
            'items.required' => 'Agregá al menos un producto.',
            'items.*.cajones.min' => 'La cantidad tiene que ser mayor a cero.',
        ]);

        DB::transaction(function () use ($pedido, $data, $request) {
            $pedido->fill(collect($data)->except('items')->all())->save();
            $pedido->items()->delete();
            $pedido->items()->createMany($data['items']);
            $pedido->syncStock($request->user()->id);
        });

        return $pedido;
    }

    private function form(?Pedido $pedido): Response
    {
        $totales = Stock::totales();
        $reservado = Stock::reservado($pedido?->id);

        return Inertia::render('avicola/pedidos/form', [
            'pedido' => $pedido,
            'productos' => $this->productos(),
            'depositos' => $this->depositos(),
            'clientes' => Cliente::query()->where('activo', true)->orderBy('nombre')
                ->get(['id', 'nombre', 'tipo', 'direccion', 'localidad', 'provincia', 'horario_desde', 'horario_hasta']),
            'vendedores' => $this->vendedores(),
            'choferes' => $this->choferes(),
            'camiones' => Pedido::query()->whereNotNull('camion')->distinct()->orderBy('camion')->pluck('camion'),
            'estados' => Pedido::ESTADOS,
            // Disponible = en depósito − reservado por otros pedidos que todavía no salieron.
            'disponibles' => $totales->keys()->merge($reservado->keys())->unique()
                ->mapWithKeys(fn ($k) => [$k => ($totales[$k] ?? 0) - ($reservado[$k] ?? 0)]),
        ]);
    }

    private function vendedores()
    {
        return User::query()->where('activo', true)
            ->whereHas('role', fn ($q) => $q->where('es_chofer', false))
            ->orderBy('name')->get(['id', 'name']);
    }
}
