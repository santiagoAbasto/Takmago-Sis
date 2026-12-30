<?php

namespace App\Http\Controllers\Sistema;

use App\Http\Controllers\Controller;
use App\Models\PalletSalida;
use App\Models\Pedido;
use App\Models\StockMovimiento;
use App\Support\Pallets;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/** Escanear la etiqueta de un pallet, con el lector o con la cámara: ver de cuándo es, sumarlo a un pedido o sacarlo del stock. */
class EscaneoController extends Controller
{
    public function index(Request $request): Response
    {
        $f = $request->validate(['codigo' => ['nullable', 'string', 'max:500'], 'pedido' => ['nullable', 'integer']]);
        $verPedidos = $request->user()->puede('pedidos', false);
        $abiertos = fn () => Pedido::query()->whereIn('estado', Pedido::EN_DEPOSITO)->with('cliente:id,nombre');
        $pedido = $verPedidos && isset($f['pedido']) ? $abiertos()->whereKey($f['pedido'])->first() : null;
        $leido = isset($f['codigo']) ? Pallets::leer($f['codigo']) : null;

        return Inertia::render('sistema/escanear', [
            'codigo' => $f['codigo'] ?? '',
            'pallet' => $leido ? $this->pallet($leido[0], $leido[1], $verPedidos) : null,
            // Cuánto de ese pallet espera el pedido elegido.
            'pendiente' => $leido && $pedido ? Pallets::pendiente($pedido, $leido[0]->producto_id) : 0,
            'pedido' => $pedido ? $this->pedido($pedido) : null,
            'pedidos' => $verPedidos ? $abiertos()->orderBy('fecha_entrega')->orderBy('id')->get(['id', 'cliente_id', 'fecha_entrega'])
                ->map(fn (Pedido $p) => ['id' => $p->id, 'cliente' => $p->cliente->nombre, 'fecha_entrega' => $p->fecha_entrega->toDateString()]) : [],
            'productos' => $this->productos(),
        ]);
    }

    /** Suma el pallet al pedido. Si el pedido no lo espera entero, vuelve a la pantalla para decir cuánto se pone. */
    public function pedidoStore(Request $request): RedirectResponse
    {
        abort_unless($request->user()->puede('pedidos', false), 403);
        $data = $request->validate([
            'codigo' => ['required', 'string', 'max:500'],
            'pedido' => ['required', $this->existe('pedidos')],
            'cajones' => ['nullable', 'integer', 'min:1'],
        ]);
        [$produccion, $orden] = $this->leer($data['codigo']);
        $sumado = Pallets::sumarAPedido((int) $data['pedido'], $produccion, $orden, isset($data['cajones']) ? (int) $data['cajones'] : null, $request->user()->id);

        if ($sumado) {
            $this->toast("Pallet {$produccion->id}-{$orden} sumado al pedido.");
        }

        // Con el código queda a la vista el pallet que hay que decidir; ya sumado, la pantalla espera el siguiente.
        return to_route('sistema.escaneo.index', array_filter(['pedido' => $data['pedido'], 'codigo' => $sumado ? null : "{$produccion->id}-{$orden}"]));
    }

    /** Saca el pallet del stock general. Es un ajuste de stock: pide ese permiso. */
    public function stockStore(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'codigo' => ['required', 'string', 'max:500'],
            'cajones' => ['required', 'integer', 'min:1'],
            'motivo' => ['required', 'string', 'max:450'],
        ], ['motivo.required' => 'Contá por qué sale del stock.']);
        [$produccion, $orden] = $this->leer($data['codigo']);
        Pallets::sacar($produccion, $orden, (int) $data['cajones'], $data['motivo'], $request->user()->id);
        $this->toast("Pallet {$produccion->id}-{$orden} descontado del stock.");

        return back();
    }

    public function destroy(Request $request, PalletSalida $salida): RedirectResponse
    {
        // Lo que salió del stock general es un ajuste: lo deshace quien puede ajustar.
        abort_unless($request->user()->puede($salida->pedido_id ? 'pedidos' : 'ajustes', ! $salida->pedido_id), 403);
        $codigo = $salida->codigo;

        try {
            Pallets::deshacer($salida, $request->user()->id);
        } catch (ValidationException $e) {
            $this->toast($e->getMessage(), 'error');

            return back();
        }

        $this->toast("Pallet {$codigo}: quedó otra vez en el depósito.");

        return back();
    }

    /** @return array{StockMovimiento, int} */
    private function leer(string $codigo): array
    {
        return Pallets::leer($codigo) ?? throw ValidationException::withMessages(['codigo' => "No encontré ese pallet en {$this->sistema()->nombre()}. Revisá que la etiqueta sea de este sistema."]);
    }

    /**
     * De cuándo es el pallet, a dónde fue y cómo están los demás de su lote (mismo producto, depósito y día).
     *
     * @return array<string, mixed>
     */
    private function pallet(StockMovimiento $produccion, int $orden, bool $verPedidos): array
    {
        $lote = StockMovimiento::query()->where('tipo', 'produccion')
            ->where('producto_id', $produccion->producto_id)->where('deposito_id', $produccion->deposito_id)
            ->whereDate('fecha_produccion', $produccion->fecha_produccion)
            ->with(['producto', 'deposito:id,nombre', 'user:id,name', 'salidas.pedido.cliente:id,nombre', 'salidas.pedido.chofer:id,name', 'salidas.ajuste:id,motivo', 'salidas.user:id,name'])
            ->orderBy('id')->get();

        $pallets = $lote->flatMap(fn (StockMovimiento $m) => array_map(function (int $n) use ($m, $verPedidos) {
            $salidas = $m->salidas->where('orden', $n)->values();

            return [
                'codigo' => "{$m->id}-{$n}",
                'armado' => $m->created_at->toIso8601String(),
                'turno' => $m->turno,
                'armado_por' => $m->armado_por,
                'cargado_por' => $m->user?->name,
                'cajones' => $m->porPallet(),
                'restante' => $m->porPallet() - $salidas->sum('cajones'),
                'salidas' => $salidas->map(fn (PalletSalida $s) => [
                    'id' => $s->id,
                    'cajones' => $s->cajones,
                    'fecha' => $s->created_at->toIso8601String(),
                    'usuario' => $s->user?->name,
                    'pedido' => $s->pedido_id,
                    'abierto' => ! $s->pedido || in_array($s->pedido->estado, Pedido::EN_DEPOSITO, true),
                    'cliente' => $verPedidos ? $s->pedido?->cliente->nombre : null,
                    'camion' => $verPedidos ? $s->pedido?->camion : null,
                    'chofer' => $verPedidos ? $s->pedido?->chofer?->name : null,
                    'motivo' => $s->ajuste?->motivo,
                ]),
            ];
        }, $m->pallets() ? range(1, $m->pallets()) : []));

        return [
            ...$pallets->firstWhere('codigo', "{$produccion->id}-{$orden}") ?? [],
            'producto_id' => $produccion->producto_id,
            'dia' => $produccion->codigo_dia,
            'deposito' => $produccion->deposito->nombre,
            'vence' => $produccion->vence(),
            'lote' => $pallets,
        ];
    }

    /** @return array<string, mixed> */
    private function pedido(Pedido $pedido): array
    {
        $salidas = PalletSalida::query()->where('pedido_id', $pedido->id)->with('produccion:id,producto_id')->latest('id')->get();

        return [
            'id' => $pedido->id,
            'cliente' => $pedido->cliente->nombre,
            'lineas' => $pedido->items()->selectRaw('producto_id, SUM(cajones) as cajones')->groupBy('producto_id')->toBase()->get()
                ->map(fn ($i) => [
                    'producto_id' => $i->producto_id,
                    'cajones' => (int) $i->cajones,
                    'escaneado' => $salidas->where('produccion.producto_id', $i->producto_id)->sum('cajones'),
                ]),
            'pallets' => $salidas->map(fn (PalletSalida $s) => ['id' => $s->id, 'codigo' => $s->codigo, 'producto_id' => $s->produccion->producto_id, 'cajones' => $s->cajones]),
        ];
    }
}
