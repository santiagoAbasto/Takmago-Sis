<?php

namespace App\Http\Controllers\Sistema;

use App\Http\Controllers\Controller;
use App\Models\Cliente;
use App\Models\Deposito;
use App\Models\HojaRuta;
use App\Models\Pedido;
use App\Models\User;
use App\Support\Ruteo;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class HojaRutaController extends Controller
{
    /** Estados que se ven en la hoja de ruta: listos para salir y ya despachados. */
    private const ESTADOS = ['para_despachar', 'en_camino', 'entregado'];

    /** Lo que todavía no se entregó: figura en la lista, tenga o no hoja de ruta. */
    private const SIN_ENTREGAR = ['para_despachar', 'en_camino'];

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

        // Lo pendiente de entrega hasta el día elegido, aunque su fecha ya haya pasado (hoy o antes) y aunque ya
        // tenga hoja de ruta. Al entregarse sale de la lista; su hoja sigue en "Hojas de ruta".
        $delDia = Pedido::query()
            ->whereIn('estado', self::SIN_ENTREGAR)
            ->whereDate('fecha_entrega', '<=', $fecha)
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
            ->orderBy('estado')->orderBy('fecha_entrega')->latest('id')
            ->get();

        $choferes = $this->choferes();

        return Inertia::render('sistema/hoja-ruta/index', [
            'filtros' => [...$f, 'fecha' => $fecha],
            // Todos los depósitos, aunque ese día no tengan pedidos (muestran 0).
            'tabsDeposito' => $this->depositos()->map(fn ($d) => [
                'id' => $d->id, 'nombre' => $d->nombre,
                'total' => (clone $delDia)->whereHas('items', fn ($i) => $i->where('deposito_id', $d->id))->count(),
            ])->values(),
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
            'transiciones' => Pedido::TRANSICIONES,
            // Las últimas hojas armadas o finalizadas, para volver a verlas después de entregar.
            'hojas' => HojaRuta::query()
                ->when($user->esChofer(), fn ($q) => $q->whereHas('pedidos', fn ($p) => $p->where('chofer_id', $user->id)))
                ->with(['deposito:id,nombre', 'chofer:id,name'])->withCount('pedidos')
                ->latest('fecha')->latest('id')->limit(15)
                ->get(['id', 'fecha', 'deposito_id', 'chofer_id', 'camion', 'estado']),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        if ($unico = $this->depositoUnico()) {
            $request->merge(['deposito_id' => $unico->id]);
        }

        $data = $request->validate([
            'pedidos' => ['required', 'array', 'min:1'],
            'pedidos.*' => [$this->existe('pedidos')->whereIn('estado', self::ESTADOS)],
            'deposito_id' => ['required', $this->activo('depositos')],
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
            $this->ordenar($hoja, $this->masCercano(Deposito::whereKey($data['deposito_id'])->firstOrFail(), $pedidos));

            return $hoja;
        });
        Ruteo::calcular($hoja);

        return to_route('sistema.hoja-ruta.show', $hoja);
    }

    public function show(Request $request, HojaRuta $hojaRuta): Response
    {
        $this->autorizar($request->user(), $hojaRuta);

        // Hojas armadas antes de tener recorrido por calles: se calcula la primera vez que se abren.
        if ($hojaRuta->ruta === null) {
            Ruteo::calcular($hojaRuta);
        }

        return Inertia::render('sistema/hoja-ruta/show', [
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
            'orden.*' => [$this->existe('pedidos')->where('hoja_ruta_id', $hojaRuta->id)],
            'optimizar' => ['nullable', 'boolean'],
            'chofer_id' => ['nullable', Rule::in($this->choferes()->modelKeys())],
            'camion' => ['nullable', 'string', 'max:20'],
        ], ['chofer_id.in' => 'Elegí un chofer activo.']);
        $this->autorizar($request->user(), $hojaRuta);

        DB::transaction(function () use ($hojaRuta, $data, $request) {
            $hojaRuta->update(collect($data)->only(['chofer_id', 'camion'])->all());
            $hojaRuta->pedidos()->update(collect($data)->only(['chofer_id', 'camion'])->all());

            if ($data['optimizar'] ?? false) {
                $this->ordenar($hojaRuta, $this->masCercano($hojaRuta->deposito, $hojaRuta->pedidos()->with('cliente')->get()));
            } elseif (isset($data['orden'])) {
                $this->ordenar($hojaRuta, $request->collect('orden')->map(fn ($id) => (int) $id)->values());
            }
        });

        // Con otro orden los desvíos marcados quedan en tramos que ya no son los mismos: se arranca de cero.
        if (($data['optimizar'] ?? false) || isset($data['orden'])) {
            $hojaRuta->update(['desvios' => null]);
            Ruteo::calcular($hojaRuta);
        }

        return back();
    }

    /**
     * "Recalcular ruta": vuelve a pedir el recorrido por calles, pasando por los puntos que se arrastraron en el mapa.
     * Sin desvíos, el motor elige el camino más rápido entre paradas.
     */
    public function recalcular(Request $request, HojaRuta $hojaRuta): RedirectResponse
    {
        $this->autorizar($request->user(), $hojaRuta);
        // Un tramo por pedido (del anterior a él) más la vuelta al depósito.
        $tramos = $hojaRuta->pedidos()->count() + 1;
        $data = $request->validate([
            'desvios' => ['nullable', 'array', 'max:25'],
            'desvios.*.tramo' => ['required', 'integer', 'min:0', 'max:'.($tramos - 1)],
            'desvios.*.lat' => ['required', 'numeric', 'between:-90,90'],
            'desvios.*.lng' => ['required', 'numeric', 'between:-180,180'],
        ]);

        $hojaRuta->update(['desvios' => array_map(fn ($d) => ['tramo' => (int) $d['tramo'], 'lat' => (float) $d['lat'], 'lng' => (float) $d['lng']], $data['desvios'] ?? []) ?: null]);
        Ruteo::calcular($hojaRuta);

        $hojaRuta->ruta && $hojaRuta->ruta['motor'] === 'osrm'
            ? $this->toast('Ruta recalculada por calles.')
            : $this->toast('No se pudo consultar el mapa de calles: el recorrido se estimó en línea recta.', 'info');

        return back();
    }

    public function despachar(Request $request, HojaRuta $hojaRuta): RedirectResponse
    {
        $this->autorizar($request->user(), $hojaRuta);

        // Sale todo junto. El stock ya lo descontaron los pedidos al cargarse (aunque no alcanzara: el faltante
        // se ve en Pedidos y en Stock); despachar no vuelve a descontar.
        try {
            DB::transaction(function () use ($hojaRuta, $request) {
                $hojaRuta->update(['estado' => 'despachada']);

                foreach ($hojaRuta->pedidos()->where('estado', 'para_despachar')->get() as $pedido) {
                    $pedido->update(['estado' => 'en_camino']);
                    $pedido->syncStock($request->user()->id);
                }
            });
        } catch (ValidationException $e) {
            $this->toast($e->getMessage(), 'error');

            return back();
        }

        $this->toast('Hoja de ruta finalizada: los pedidos están en camino.');

        return back();
    }

    /**
     * Cancela la hoja: sus pedidos sin entregar vuelven a «Listo para entregar», sin hoja, y siguen cargados (con
     * su stock descontado) para armarles otra. Lo entregado queda como está.
     */
    public function cancelar(Request $request, HojaRuta $hojaRuta): RedirectResponse
    {
        abort_if($request->user()->esChofer(), 403);

        DB::transaction(function () use ($hojaRuta, $request) {
            $hojaRuta->update(['estado' => 'cancelada']);

            foreach ($hojaRuta->pedidos()->whereIn('estado', ['para_despachar', 'en_camino'])->get() as $pedido) {
                $pedido->update(['estado' => 'para_despachar', 'hoja_ruta_id' => null, 'orden_ruta' => null]);
                $pedido->syncStock($request->user()->id);
            }
        });
        $this->toast('Hoja de ruta cancelada: los pedidos sin entregar volvieron a «Listo para entregar».');

        return to_route('sistema.hoja-ruta.index');
    }

    public function estado(Request $request, Pedido $pedido): RedirectResponse
    {
        $user = $request->user();
        abort_if($user->esChofer() && $pedido->chofer_id !== $user->id, 403);
        // Desde la hoja de ruta solo se mueven pedidos que ya están en ella, y por los pasos permitidos.
        abort_unless(in_array($pedido->estado, self::ESTADOS, true), 404);
        $data = $request->validate(['estado' => ['required', Rule::in(self::ESTADOS)]]);

        if (! $pedido->puedePasarA($data['estado'])) {
            $this->toast('Un pedido entregado solo puede volver a «En camino».', 'error');

            return back();
        }

        try {
            DB::transaction(function () use ($pedido, $data, $user) {
                $pedido->update($data);
                $pedido->syncStock($user->id);
            });
        } catch (ValidationException $e) {
            $this->toast($e->getMessage(), 'error');
        }

        return back();
    }

    /** Un chofer solo ve y mueve las hojas en las que tiene pedidos. */
    private function autorizar(User $user, HojaRuta $hoja): void
    {
        abort_if($user->esChofer()
            && $hoja->chofer_id !== $user->id
            && ! $hoja->pedidos()->where('chofer_id', $user->id)->exists(), 403, 'Esta hoja de ruta es de otro chofer.');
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
