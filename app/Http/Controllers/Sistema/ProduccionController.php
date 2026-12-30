<?php

namespace App\Http\Controllers\Sistema;

use App\Http\Controllers\Controller;
use App\Models\Deposito;
use App\Models\InsumoMovimiento;
use App\Models\Producto;
use App\Models\StockMovimiento;
use App\Support\Etiqueta;
use App\Support\Stock;
use Illuminate\Contracts\View\View;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ProduccionController extends Controller
{
    public function create(Request $request): Response
    {
        $user = $request->user();

        return Inertia::render('sistema/produccion/create', [
            'productos' => $this->productos(),
            'depositos' => Deposito::query()->where('activo', true)->where('tipo', 'productivo')->orderBy('id')->get(['id', 'nombre']),
            'defaults' => [
                'deposito_id' => $this->depositoUnico()->id ?? $user->deposito_id,
                // Sin turno asignado (o uno que este sistema no tiene), se propone según la hora.
                'turno' => isset($this->sistema()->turnos()[$user->turno ?? '']) ? $user->turno : $this->sistema()->turnoPorHora(now()->hour),
            ],
            'historial' => $this->consulta([])->count(),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $this->validar($request);

        $movimiento = DB::transaction(function () use ($data, $request) {
            $movimiento = StockMovimiento::create([
                'producto_id' => $data['producto_id'],
                'deposito_id' => $data['deposito_id'],
                'turno' => $data['turno'],
                'armado_por' => $data['armado_por'] ?? null,
                'fecha_produccion' => Carbon::today(),
                'cajones' => $data['cajones'],
                'por_pallet' => $data['por_pallet'],
                'tipo' => 'produccion',
                'user_id' => $request->user()->id,
            ]);
            $this->consumir($movimiento);

            return $movimiento;
        });
        $this->toast('Producción registrada.');

        if ($pallets = $movimiento->pallets()) {
            Inertia::flash('etiquetas', ['movimiento' => $movimiento->id, 'pallets' => $pallets]);
        }

        return back();
    }

    public function index(Request $request): Response
    {
        $f = $this->filtros($request);
        $consulta = $this->consulta($f);

        return Inertia::render('sistema/produccion/index', [
            'filtros' => $f,
            'registros' => (clone $consulta)->with(['user:id,name', 'deposito:id,nombre', 'producto'])
                ->latest()->paginate(15)->withQueryString()->through(fn (StockMovimiento $r) => $r->append('codigo_dia')->setAttribute('etiquetas', $r->pallets())->makeHidden('producto')),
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
            if ([$movimiento->producto_id, $movimiento->deposito_id, $movimiento->cajones] === [(int) $data['producto_id'], (int) $data['deposito_id'], $data['cajones']]) {
                $movimiento->update(collect($data)->only(['turno', 'armado_por'])->all());

                return;
            }

            $this->exigirSinEscanear($movimiento);
            // Lo que se le quita a este registro tiene que seguir en el depósito: si ya salió en pedidos, no se puede.
            $antes = $movimiento->producto_id.'-'.$movimiento->deposito_id;
            $despues = $data['producto_id'].'-'.$data['deposito_id'];
            Stock::exigir([$antes => $movimiento->cajones - ($antes === $despues ? $data['cajones'] : 0)], 'cajones', 'Ese cambio deja el stock en negativo: parte de esta producción ya salió.');
            $movimiento->update(collect($data)->only(['producto_id', 'deposito_id', 'turno', 'armado_por', 'cajones', 'por_pallet'])->all());
            // Los insumos que consumió se recalculan con el producto y la cantidad nuevos.
            InsumoMovimiento::query()->where('stock_movimiento_id', $movimiento->id)->delete();
            $this->consumir($movimiento);
        });
        $this->toast('Registro actualizado.');

        return back();
    }

    public function destroy(StockMovimiento $movimiento): RedirectResponse
    {
        abort_unless($movimiento->tipo === 'produccion', 404);

        try {
            DB::transaction(function () use ($movimiento) {
                $this->exigirSinEscanear($movimiento);
                Stock::exigir([$movimiento->producto_id.'-'.$movimiento->deposito_id => $movimiento->cajones], 'cajones', 'No se puede borrar: parte de esta producción ya salió.');
                // Lo que consumió de insumos vuelve al stock.
                InsumoMovimiento::query()->where('stock_movimiento_id', $movimiento->id)->delete();
                $movimiento->delete();
            });
        } catch (ValidationException $e) {
            $this->toast($e->getMessage(), 'error');

            return back();
        }

        $this->toast('Registro eliminado.');

        return back();
    }

    /** Una etiqueta por pallet completo, lista para imprimir desde el navegador. */
    public function etiquetas(StockMovimiento $movimiento): View
    {
        abort_unless($movimiento->pallets() > 0, 404);
        $config = Etiqueta::config();

        return view('etiquetas', [
            'sistema' => $this->sistema()->nombre(),
            'etiquetas' => array_map(fn (int $n) => Etiqueta::armar($movimiento, $n, $this->sistema(), $config), range(1, $movimiento->pallets())),
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $registros = $this->consulta($this->filtros($request))->with(['user:id,name', 'deposito:id,nombre', 'producto'])->latest()->get();
        $turnos = $this->sistema()->turnos();

        return $this->csv('produccion-'.now()->format('Y-m-d').'.csv',
            ['Fecha', 'Hora', 'Depósito', 'Turno', 'Código', 'Producto', 'Total '.$this->sistema()->unidadDeConteo(), 'Operario'],
            $registros->map(fn (StockMovimiento $r) => [$r->created_at->format('d/m/Y'), $r->created_at->format('H:i'), $r->deposito->nombre,
                $turnos[$r->turno] ?? $r->turno, $r->producto->codigo, $r->producto->nombre, $r->cajones, $r->user?->name]));
    }

    /**
     * Al ingresar producto terminado se descuentan los insumos que lleva, según su consumo por pallet
     * (Configuración → Insumos): 28 bolsas por pallet y 1 pallet + 19 paquetes de 28 = 47 bolsas.
     * Sin medida de pallet no hay cómo calcularlo. No frena la carga: si el insumo no alcanza, queda en
     * negativo y el dashboard lo marca, porque lo producido ya se hizo.
     */
    private function consumir(StockMovimiento $movimiento): void
    {
        $producto = Producto::query()->findOrFail($movimiento->producto_id);
        $porPallet = $producto->cantidad(1, 0);

        if ($porPallet < 1 || $movimiento->cajones < 1) {
            return;
        }

        foreach ($producto->insumos()->where('activo', true)->where('descuento_automatico', true)->wherePivot('por_pallet', '>', 0)->get() as $insumo) {
            $usado = round((float) $insumo->getRelationValue('pivot')?->getAttribute('por_pallet') * $movimiento->cajones / $porPallet, 2);

            if ($usado > 0) {
                InsumoMovimiento::create([
                    'insumo_id' => $insumo->id,
                    'deposito_id' => $movimiento->deposito_id,
                    'cantidad' => -$usado,
                    'tipo' => 'consumo',
                    'stock_movimiento_id' => $movimiento->id,
                    'user_id' => $movimiento->user_id,
                ]);
            }
        }
    }

    /** Un pallet escaneado ya está en un pedido o fuera del stock: su producción no puede cambiar de producto, depósito ni cantidad. */
    private function exigirSinEscanear(StockMovimiento $movimiento): void
    {
        // El mismo bloqueo que toma quien escanea.
        Producto::query()->lockForUpdate()->find($movimiento->producto_id);

        if ($movimiento->salidas()->exists()) {
            throw ValidationException::withMessages(['cajones' => 'Ya se escanearon pallets de este registro: solo podés cambiar el turno y quién lo armó. Para lo demás, primero quitá esos pallets en «Escanear».']);
        }
    }

    /** @return array<string, mixed> */
    private function validar(Request $request, ?StockMovimiento $movimiento = null): array
    {
        if ($unico = $this->depositoUnico()) {
            $request->merge(['deposito_id' => $movimiento->deposito_id ?? $unico->id]);
        }

        // La producción se carga en pallets y bultos, sin unidades sueltas (reunión del 23/12). Un registro viejo que las
        // tiene se puede editar sin perderlas, pero no sumar más.
        $total = $movimiento->cajones ?? 0;
        $porBulto = $movimiento ? (int) $movimiento->producto->maples_por_cajon : 0;
        $sueltas = $porBulto ? $total % $porBulto : $total;

        $data = $request->validate([
            'producto_id' => ['required', $this->activo('productos', $movimiento?->producto_id)],
            'deposito_id' => ['required', $this->activo('depositos', $movimiento?->deposito_id)],
            'turno' => ['required', Rule::in(array_keys($this->sistema()->turnos()))],
            // Más largo no entra en la etiqueta.
            'armado_por' => ['nullable', 'string', 'max:60'],
            'pallets' => ['nullable', 'integer', 'min:0', 'max:1000'],
            // Bultos: cajones (Avícola) o paquetes (Recyclamen).
            'cajones' => ['nullable', 'integer', 'min:0', 'max:100000'],
            'unidades' => ['nullable', 'integer', 'min:0', "max:{$sueltas}"],
        ], ['unidades.max' => 'La producción se carga en pallets y '.$this->sistema()->unidades()['bulto'][1].', sin unidades sueltas.', 'deposito_id.required' => 'Elegí el depósito.', 'producto_id.required' => 'Elegí el producto.']);

        // Todo se suma en la unidad de conteo con las medidas del producto (Configuración → Productos):
        // 2 pallets + 8 cajones = 2 × cajones por pallet + 8; en Recyclamen, 1 pallet + 3 paquetes = 1 × 28 × 125 + 3 × 125.
        // Si el pallet pasa a ser de 4.000 o 5.000, se cambia ahí.
        $producto = Producto::query()->whereKey($data['producto_id'])->firstOrFail();
        $data['cajones'] = $producto->cantidad((int) ($data['pallets'] ?? 0), (int) ($data['cajones'] ?? 0), (int) ($data['unidades'] ?? 0));
        $data['por_pallet'] = $producto->cantidad(1, 0);

        if ($data['cajones'] < 1) {
            throw ValidationException::withMessages(['cajones' => 'Cargá cuántos pallets o '.$this->sistema()->unidades()['bulto'][1].' armaste.']);
        }

        return $data;
    }

    /** @return array<string, mixed> */
    private function filtros(Request $request): array
    {
        return $request->validate([
            'q' => ['nullable', 'string', 'max:100'],
            'dias' => ['nullable', 'in:1,7,30,todos'],
            'turno' => ['nullable', Rule::in(array_keys($this->sistema()->turnos()))],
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
