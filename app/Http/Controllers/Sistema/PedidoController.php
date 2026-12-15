<?php

namespace App\Http\Controllers\Sistema;

use App\Http\Controllers\Controller;
use App\Models\Cliente;
use App\Models\Pedido;
use App\Models\PedidoItem;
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
            'dias' => ['nullable', 'in:7,30,90,todos,recientes'],
            'cliente' => ['nullable', 'integer'],
            'vendedor' => ['nullable', 'integer'],
            'camion' => ['nullable', 'string', 'max:20'],
        ]);
        $dias = $f['dias'] ?? '7';

        $base = Pedido::query()
            ->when(! in_array($dias, ['todos', 'recientes'], true), fn ($q) => $q->where('fecha', '>=', Carbon::today()->subDays((int) $dias - 1)))
            ->when($f['q'] ?? null, function ($q, $texto) {
                $numero = (int) ltrim($texto, '#0');
                $q->where(fn ($w) => $w->whereHas('cliente', fn ($c) => $c->where('nombre', 'like', "%{$texto}%"))
                    ->when($numero, fn ($w) => $w->orWhere('id', $numero)));
            })
            ->when($f['cliente'] ?? null, fn ($q, $id) => $q->where('cliente_id', $id))
            ->when($f['vendedor'] ?? null, fn ($q, $id) => $q->where('vendedor_id', $id))
            ->when($f['camion'] ?? null, fn ($q, $c) => $q->where('camion', $c));

        $tabs = $this->depositos()->map(fn ($d) => [
            'id' => $d->id,
            'nombre' => $d->nombre,
            'total' => (clone $base)->whereHas('items', fn ($i) => $i->where('deposito_id', $d->id))->count(),
        ]);

        $filtrado = (clone $base)->when($f['deposito'] ?? null, fn ($q, $id) => $q->whereHas('items', fn ($i) => $i->where('deposito_id', $id)));

        $pedidos = (clone $filtrado)
            ->with(['cliente:id,nombre,tipo', 'vendedor:id,name', 'items:id,pedido_id,producto_id,cajones'])
            // "Más reciente": todos los pedidos, primero el último que se cargó.
            ->when($dias === 'recientes', fn ($q) => $q->latest('created_at'))
            // Si no, por número de pedido, el más nuevo arriba.
            ->latest('id')
            ->paginate(10)->withQueryString();

        // Pedidos cargados sin stock suficiente: el administrador ve cuánto le falta a cada uno.
        $faltantes = Stock::faltantes();
        $pedidos->getCollection()->each(fn (Pedido $p) => $p->setAttribute(
            'falta_stock',
            isset($faltantes[$p->id]) ? Stock::textoFaltantes($faltantes[$p->id]) : null,
        ));

        $totales = PedidoItem::query()
            ->whereIn('pedido_id', (clone $filtrado)->where('estado', '!=', 'cancelado')->select('id'))
            ->selectRaw('producto_id, SUM(cajones) as cajones')->groupBy('producto_id')->get();

        return Inertia::render('sistema/pedidos/index', [
            'filtros' => [...$f, 'dias' => $dias],
            'tabs' => $tabs,
            'totalPedidos' => (clone $base)->count(),
            'pedidos' => $pedidos,
            'totales' => $totales,
            'productos' => $this->productos(),
            'clientes' => Cliente::query()->orderBy('nombre')->get(['id', 'nombre']),
            'vendedores' => $this->vendedores(),
            'choferes' => $this->choferes(),
            'camiones' => Pedido::query()->whereNotNull('camion')->distinct()->orderBy('camion')->pluck('camion'),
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
        $this->avisarGuardado($pedido, 'Pedido #'.str_pad((string) $pedido->id, 4, '0', STR_PAD_LEFT).' creado.');

        return to_route('sistema.pedidos.edit', $pedido);
    }

    public function update(Request $request, Pedido $pedido): RedirectResponse
    {
        $this->guardar($pedido, $request);
        $this->avisarGuardado($pedido, 'Cambios guardados.');

        return back();
    }

    public function destroy(Pedido $pedido): RedirectResponse
    {
        if ($pedido->salio()) {
            $this->toast('Este pedido ya salió del depósito y no se puede borrar. Si volvió sin entregarse, pasalo a «Listo para entregar» y después cancelalo.', 'error');

            return back();
        }

        $pedido->delete();
        $this->toast('Pedido eliminado.');

        return to_route('sistema.pedidos.index');
    }

    public function chofer(Request $request, Pedido $pedido): RedirectResponse
    {
        $data = $request->validate(['chofer_id' => ['nullable', Rule::in($this->choferes()->modelKeys())]]);
        $pedido->update($data);

        return back();
    }

    private function guardar(Pedido $pedido, Request $request): Pedido
    {
        // Lo que ya salió del depósito conserva sus productos: solo cambian los datos generales y el estado.
        $salio = $pedido->salio();
        $items = $pedido->exists ? $pedido->items()->get() : collect();

        // Con un solo depósito el pedido no elige de dónde sale: todo sale de ahí.
        if ($unico = $this->depositoUnico()) {
            $request->merge(['items' => array_map(fn ($i) => is_array($i) ? ['deposito_id' => $unico->id, ...$i] : $i, (array) $request->input('items', []))]);
        }

        $data = $request->validate([
            'cliente_id' => ['required', $this->activo('clientes', $pedido->cliente_id)],
            'vendedor_id' => ['required', Rule::in([...$this->vendedores()->modelKeys(), $pedido->vendedor_id])],
            'chofer_id' => ['nullable', Rule::in([...$this->choferes()->modelKeys(), $pedido->chofer_id])],
            'camion' => ['nullable', 'string', 'max:20'],
            'estado' => ['required', Rule::in($pedido->exists ? Pedido::TRANSICIONES[$pedido->estado] : array_keys(Pedido::ESTADOS))],
            'fecha' => ['required', 'date'],
            'fecha_entrega' => ['required', 'date'],
            'lugar_entrega' => ['nullable', 'string', 'max:255'],
            'observaciones' => ['nullable', 'string', 'max:2000'],
            'items' => [$salio ? 'nullable' : 'required', 'array', 'min:1'],
            'items.*.producto_id' => ['required', $this->activo('productos', ...$items->pluck('producto_id'))],
            'items.*.deposito_id' => ['required', $this->activo('depositos', ...$items->pluck('deposito_id'))],
            'items.*.cajones' => ['required', 'integer', 'min:1', 'max:100000'],
        ], [
            'items.required' => 'Agregá al menos un producto.',
            'items.*.cajones.min' => 'La cantidad tiene que ser mayor a cero.',
            'estado.in' => 'Ese cambio de estado no está permitido: lo que salió del depósito no se cancela, lo finalizado solo vuelve a «En camino» y lo cancelado se reactiva como «Pendiente».',
            'vendedor_id.in' => 'Elegí un vendedor activo.',
            'chofer_id.in' => 'Elegí un chofer activo.',
        ]);

        DB::transaction(function () use ($pedido, $data, $request, $salio) {
            $pedido->fill(collect($data)->except('items')->all())->save();

            if (! $salio) {
                $pedido->items()->delete();
                $pedido->items()->createMany($data['items']);
            }

            $pedido->syncStock($request->user()->id);
        });

        return $pedido;
    }

    /** El pedido se guarda aunque no alcance el stock; en ese caso el aviso dice cuánto falta. */
    private function avisarGuardado(Pedido $pedido, string $mensaje): void
    {
        $falta = Stock::faltantes()[$pedido->id] ?? null;

        $falta
            ? $this->toast($mensaje.' Ojo: no alcanza el stock, '.Stock::textoFaltantes($falta).'. Quedó cargado igual y marcado en el listado.', 'warning')
            : $this->toast($mensaje);
    }

    private function form(?Pedido $pedido): Response
    {
        return Inertia::render('sistema/pedidos/form', [
            'pedido' => $pedido,
            'productos' => $this->productos(),
            'depositos' => $this->depositos(),
            'clientes' => Cliente::query()->where('activo', true)->orderBy('nombre')
                ->get(['id', 'nombre', 'tipo', 'direccion', 'localidad', 'provincia', 'horario_desde', 'horario_hasta']),
            'vendedores' => $this->vendedores(),
            'choferes' => $this->choferes(),
            'camiones' => Pedido::query()->whereNotNull('camion')->distinct()->orderBy('camion')->pluck('camion'),
            'estados' => Pedido::ESTADOS,
            'transiciones' => Pedido::TRANSICIONES,
            // Disponible = en depósito, sin contar lo que ya descontó este mismo pedido (los demás ya descontaron lo suyo).
            'disponibles' => Stock::totales(exceptoPedido: $pedido?->id),
            // Vencimiento del lote que le toca a este pedido en cada "producto-deposito" (Avícola).
            'vencimientos' => Stock::vencimientos($pedido),
        ]);
    }
}
