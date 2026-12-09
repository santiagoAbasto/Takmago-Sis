<?php

namespace App\Http\Controllers\Avicola;

use App\Http\Controllers\Controller;
use App\Models\Cliente;
use App\Models\Deposito;
use App\Models\HojaRuta;
use App\Models\Pedido;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class HojaRutaController extends Controller
{
    /** Estados que se ven en la hoja de ruta: listos para salir y ya despachados. */
    private const ESTADOS = ['para_despachar', 'en_camino', 'entregado'];

    public function index(Request $request): Response
    {
        $f = $request->validate([
            'fecha' => ['nullable', 'date'],
            'deposito' => ['nullable', 'integer'],
            'chofer' => ['nullable', 'integer'],
            'q' => ['nullable', 'string', 'max:100'],
            'localidad' => ['nullable', 'string', 'max:100'],
            'camion' => ['nullable', 'string', 'max:20'],
        ]);
        $fecha = $f['fecha'] ?? Carbon::tomorrow()->toDateString();
        $user = $request->user();

        $delDia = Pedido::query()
            ->whereIn('estado', self::ESTADOS)
            ->whereDate('fecha_entrega', $fecha)
            // Cada chofer ve solo lo que tiene que entregar.
            ->when($user->esChofer(), fn ($q) => $q->where('chofer_id', $user->id));

        $porDeposito = (clone $delDia)->when($f['deposito'] ?? null, fn ($q, $id) => $q->whereHas('items', fn ($i) => $i->where('deposito_id', $id)));

        $pedidos = (clone $porDeposito)
            ->when($f['chofer'] ?? null, fn ($q, $id) => $q->where('chofer_id', $id))
            ->when($f['camion'] ?? null, fn ($q, $c) => $q->where('camion', $c))
            ->when($f['localidad'] ?? null, fn ($q, $l) => $q->whereHas('cliente', fn ($c) => $c->where('localidad', $l)))
            ->when($f['q'] ?? null, function ($q, $texto) {
                $numero = (int) ltrim($texto, '#0');
                $q->where(fn ($w) => $w->whereHas('cliente', fn ($c) => $c->where('nombre', 'like', "%{$texto}%")->orWhere('direccion', 'like', "%{$texto}%"))
                    ->when($numero, fn ($w) => $w->orWhere('id', $numero)));
            })
            ->with(['cliente', 'items:id,pedido_id,producto_id,deposito_id,cajones', 'chofer:id,name', 'hojaRuta:id'])
            ->orderBy('estado')->latest('id')
            ->get();

        $choferes = $this->choferes();

        return Inertia::render('avicola/hoja-ruta/index', [
            'filtros' => [...$f, 'fecha' => $fecha],
            'tabsDeposito' => $this->depositos()->map(fn ($d) => [
                'id' => $d->id, 'nombre' => $d->nombre,
                'total' => (clone $delDia)->whereHas('items', fn ($i) => $i->where('deposito_id', $d->id))->count(),
            ])->filter(fn ($t) => $t['total'] > 0)->values(),
            'totalDia' => (clone $delDia)->count(),
            'tabsChofer' => $choferes->map(fn ($c) => [
                'id' => $c->id, 'nombre' => $c->name,
                'total' => (clone $porDeposito)->where('chofer_id', $c->id)->count(),
            ])->filter(fn ($t) => $t['total'] > 0)->values(),
            'totalDeposito' => (clone $porDeposito)->count(),
            'pedidos' => $pedidos,
            'productos' => $this->productos(),
            'depositos' => $this->depositos(),
            'localidades' => Cliente::query()->whereNotNull('localidad')->distinct()->orderBy('localidad')->pluck('localidad'),
            'camiones' => Pedido::query()->whereNotNull('camion')->distinct()->orderBy('camion')->pluck('camion'),
            // En la hoja de ruta se habla de despacho y entrega (así figura en el diseño).
            'estados' => ['para_despachar' => 'Para despachar', 'en_camino' => 'En camino', 'entregado' => 'Entregado'],
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'pedidos' => ['required', 'array', 'min:1'],
            'pedidos.*' => [Rule::exists('pedidos', 'id')->whereIn('estado', self::ESTADOS)],
            'deposito_id' => ['required', Rule::exists('depositos', 'id')],
            'fecha' => ['required', 'date'],
        ], ['pedidos.required' => 'Seleccioná al menos un pedido.']);

        $pedidos = Pedido::with('cliente')->findMany($data['pedidos']);

        $hoja = DB::transaction(function () use ($data, $pedidos, $request) {
            $hoja = HojaRuta::create([
                'fecha' => $data['fecha'],
                'deposito_id' => $data['deposito_id'],
                // Si todos los pedidos ya tenían el mismo chofer o camión, la hoja lo hereda.
                'chofer_id' => $pedidos->pluck('chofer_id')->unique()->count() === 1 ? $pedidos->first()->chofer_id : null,
                'camion' => $pedidos->pluck('camion')->unique()->count() === 1 ? $pedidos->first()->camion : null,
                'created_by' => $request->user()->id,
            ]);
            $this->ordenar($hoja, $this->masCercano(Deposito::find($data['deposito_id']), $pedidos));

            return $hoja;
        });

        return to_route('avicola.hoja-ruta.show', $hoja);
    }

    public function show(HojaRuta $hojaRuta): Response
    {
        return Inertia::render('avicola/hoja-ruta/show', [
            'hoja' => $hojaRuta->load(['deposito', 'creador:id,name', 'pedidos.cliente', 'pedidos.items:id,pedido_id,producto_id,cajones']),
            'productos' => $this->productos(),
            'choferes' => $this->choferes(),
            'camiones' => Pedido::query()->whereNotNull('camion')->distinct()->orderBy('camion')->pluck('camion'),
        ]);
    }

    public function update(Request $request, HojaRuta $hojaRuta): RedirectResponse
    {
        $data = $request->validate([
            'orden' => ['nullable', 'array'],
            'orden.*' => [Rule::exists('pedidos', 'id')->where('hoja_ruta_id', $hojaRuta->id)],
            'optimizar' => ['nullable', 'boolean'],
            'chofer_id' => ['nullable', Rule::exists('users', 'id')],
            'camion' => ['nullable', 'string', 'max:20'],
        ]);

        DB::transaction(function () use ($hojaRuta, $data) {
            $hojaRuta->update(collect($data)->only(['chofer_id', 'camion'])->all());
            $hojaRuta->pedidos()->update(collect($data)->only(['chofer_id', 'camion'])->all());

            if ($data['optimizar'] ?? false) {
                $this->ordenar($hojaRuta, $this->masCercano($hojaRuta->deposito, $hojaRuta->pedidos()->with('cliente')->get()));
            } elseif (isset($data['orden'])) {
                $this->ordenar($hojaRuta, collect($data['orden']));
            }
        });

        return back();
    }

    public function despachar(Request $request, HojaRuta $hojaRuta): RedirectResponse
    {
        DB::transaction(function () use ($hojaRuta, $request) {
            $hojaRuta->update(['estado' => 'despachada']);

            foreach ($hojaRuta->pedidos()->where('estado', 'para_despachar')->get() as $pedido) {
                $pedido->update(['estado' => 'en_camino']);
                $pedido->syncStock($request->user()->id);
            }
        });
        $this->toast('Hoja de ruta despachada: los pedidos salieron del stock.');

        return back();
    }

    public function estado(Request $request, Pedido $pedido): RedirectResponse
    {
        $data = $request->validate(['estado' => ['required', Rule::in(self::ESTADOS)]]);
        $user = $request->user();
        abort_if($user->esChofer() && $pedido->chofer_id !== $user->id, 403);

        $pedido->update($data);
        $pedido->syncStock($user->id);

        return back();
    }

    /** @param Collection<int, int> $ids */
    private function ordenar(HojaRuta $hoja, Collection $ids): void
    {
        foreach ($ids->values() as $i => $id) {
            Pedido::whereKey($id)->update(['hoja_ruta_id' => $hoja->id, 'orden_ruta' => $i + 1]);
        }
    }

    /**
     * Recorrido por el vecino más cercano desde el depósito: simple y suficiente para pocas paradas.
     *
     * @param  Collection<int, Pedido>  $pedidos
     * @return Collection<int, int>
     */
    private function masCercano(Deposito $deposito, Collection $pedidos): Collection
    {
        $actual = [$deposito->lat, $deposito->lng];
        $pendientes = $pedidos->keyBy('id');
        $orden = collect();

        while ($pendientes->isNotEmpty()) {
            $siguiente = $pendientes->sortBy(fn (Pedido $p) => $p->cliente->lat === null || $actual[0] === null
                ? PHP_INT_MAX
                : ($p->cliente->lat - $actual[0]) ** 2 + (($p->cliente->lng - $actual[1]) * cos(deg2rad($actual[0]))) ** 2
            )->first();
            $orden->push($siguiente->id);
            $actual = [$siguiente->cliente->lat ?? $actual[0], $siguiente->cliente->lng ?? $actual[1]];
            $pendientes->forget($siguiente->id);
        }

        return $orden;
    }
}
