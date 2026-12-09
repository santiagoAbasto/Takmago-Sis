<?php

namespace App\Http\Controllers\Avicola;

use App\Http\Controllers\Controller;
use App\Models\Deposito;
use App\Models\Producto;
use App\Models\StockMovimiento;
use App\Support\Stock;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ProduccionController extends Controller
{
    public function create(Request $request): Response
    {
        $user = $request->user();

        return Inertia::render('avicola/produccion/create', [
            'productos' => $this->productos(),
            'depositos' => Deposito::query()->where('activo', true)->where('tipo', 'productivo')->orderBy('id')->get(['id', 'nombre']),
            'defaults' => [
                'deposito_id' => $user->deposito_id,
                // Sin turno asignado, se propone según la hora.
                'turno' => $user->turno ?? (now()->hour < 14 ? 'manana' : 'tarde'),
            ],
            'historial' => $this->consulta([])->count(),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $this->validar($request);

        StockMovimiento::create([
            'producto_id' => $data['producto_id'],
            'deposito_id' => $data['deposito_id'],
            'turno' => $data['turno'],
            'fecha_produccion' => Carbon::today(),
            'cajones' => $data['cajones'],
            'tipo' => 'produccion',
            'user_id' => $request->user()->id,
        ]);
        $this->toast('Producción registrada.');

        return back();
    }

    public function index(Request $request): Response
    {
        $f = $this->filtros($request);
        $consulta = $this->consulta($f);

        return Inertia::render('avicola/produccion/index', [
            'filtros' => $f,
            'registros' => (clone $consulta)->with(['user:id,name', 'deposito:id,nombre'])
                ->latest()->paginate(15)->withQueryString(),
            'totales' => (clone $consulta)->selectRaw('producto_id, SUM(cajones) as cajones')->groupBy('producto_id')->get(),
            'productos' => $this->productos(),
            'depositos' => $this->depositos(),
        ]);
    }

    public function update(Request $request, StockMovimiento $movimiento): RedirectResponse
    {
        abort_unless($movimiento->tipo === 'produccion', 404);
        $data = $this->validar($request, $movimiento);

        DB::transaction(function () use ($movimiento, $data) {
            // Lo que se le quita a este registro tiene que seguir en el depósito: si ya salió en pedidos, no se puede.
            $antes = $movimiento->producto_id.'-'.$movimiento->deposito_id;
            $despues = $data['producto_id'].'-'.$data['deposito_id'];
            Stock::exigir([$antes => $movimiento->cajones - ($antes === $despues ? $data['cajones'] : 0)], 'cajones', 'Ese cambio deja el stock en negativo: parte de esta producción ya salió.');
            $movimiento->update(collect($data)->only(['producto_id', 'deposito_id', 'turno', 'cajones'])->all());
        });
        $this->toast('Registro actualizado.');

        return back();
    }

    public function destroy(StockMovimiento $movimiento): RedirectResponse
    {
        abort_unless($movimiento->tipo === 'produccion', 404);

        try {
            DB::transaction(function () use ($movimiento) {
                Stock::exigir([$movimiento->producto_id.'-'.$movimiento->deposito_id => $movimiento->cajones], 'cajones', 'No se puede borrar: parte de esta producción ya salió.');
                $movimiento->delete();
            });
        } catch (ValidationException $e) {
            $this->toast($e->getMessage(), 'error');

            return back();
        }

        $this->toast('Registro eliminado.');

        return back();
    }

    public function export(Request $request): StreamedResponse
    {
        $registros = $this->consulta($this->filtros($request))->with(['user:id,name', 'deposito:id,nombre', 'producto'])->latest()->get();

        return $this->csv('produccion-'.now()->format('Y-m-d').'.csv',
            ['Fecha', 'Hora', 'Depósito', 'Turno', 'Código', 'Producto', 'Total cajones', 'Operario'],
            $registros->map(fn (StockMovimiento $r) => [$r->created_at->format('d/m/Y'), $r->created_at->format('H:i'), $r->deposito->nombre,
                $r->turno === 'manana' ? 'Mañana' : 'Tarde', $r->producto->codigo, $r->producto->nombre, $r->cajones, $r->user?->name]));
    }

    /** @return array<string, mixed> */
    private function validar(Request $request, ?StockMovimiento $movimiento = null): array
    {
        $data = $request->validate([
            'producto_id' => ['required', $this->activo('productos', $movimiento?->producto_id)],
            'deposito_id' => ['required', $this->activo('depositos', $movimiento?->deposito_id)],
            'turno' => ['required', 'in:manana,tarde'],
            'pallets' => ['nullable', 'integer', 'min:0', 'max:1000'],
            'cajones' => ['nullable', 'integer', 'min:0', 'max:100000'],
        ], ['deposito_id.required' => 'Elegí el depósito.', 'producto_id.required' => 'Elegí el producto.']);

        // Pallets y cajones se suman: 2 pallets + 8 cajones = 2 × cajones por pallet + 8.
        $porPallet = (int) Producto::whereKey($data['producto_id'])->value('cajones_por_pallet');
        $data['cajones'] = ($data['pallets'] ?? 0) * $porPallet + ($data['cajones'] ?? 0);

        if ($data['cajones'] < 1) {
            throw ValidationException::withMessages(['cajones' => 'Cargá cuántos cajones o pallets armaste.']);
        }

        return $data;
    }

    /** @return array<string, mixed> */
    private function filtros(Request $request): array
    {
        return $request->validate([
            'q' => ['nullable', 'string', 'max:100'],
            'dias' => ['nullable', 'in:1,7,30,todos'],
            'turno' => ['nullable', 'in:manana,tarde'],
            'producto' => ['nullable', 'integer'],
            'deposito' => ['nullable', 'integer'],
        ]) + ['dias' => '7'];
    }

    /**
     * @param  array<string, mixed>  $f
     * @return Builder<StockMovimiento>
     */
    private function consulta(array $f): Builder
    {
        $dias = $f['dias'] ?? '7';

        return StockMovimiento::query()->where('tipo', 'produccion')
            ->when($dias !== 'todos', fn ($q) => $q->where('created_at', '>=', Carbon::today()->subDays((int) $dias - 1)))
            ->when($f['turno'] ?? null, fn ($q, $t) => $q->where('turno', $t))
            ->when($f['producto'] ?? null, fn ($q, $id) => $q->where('producto_id', $id))
            ->when($f['deposito'] ?? null, fn ($q, $id) => $q->where('deposito_id', $id))
            ->when($f['q'] ?? null, fn ($q, $t) => $q->where(fn ($w) => $w
                ->whereHas('user', fn ($u) => $u->where('name', 'like', "%{$t}%"))
                ->orWhereHas('producto', fn ($p) => $p->where('nombre', 'like', "%{$t}%")->orWhere('codigo', $t))));
    }
}
