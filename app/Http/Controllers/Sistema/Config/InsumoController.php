<?php

namespace App\Http\Controllers\Sistema\Config;

use App\Http\Controllers\Controller;
use App\Models\Insumo;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class InsumoController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('sistema/config/insumos', [
            'insumos' => Insumo::query()->with(['productos:id', 'consumos:id'])->orderBy('id')->get()
                ->map(fn (Insumo $i) => [
                    ...$i->only(['id', 'codigo', 'nombre', 'descripcion', 'categoria', 'unidad', 'stock_minimo', 'descuento_automatico', 'activo']),
                    'productos' => $i->productos->pluck('id'),
                    'consumos' => $i->consumos->map(fn ($p) => ['producto_id' => $p->id, 'cantidad' => (float) $p->getRelationValue('pivot')->cantidad])->values(),
                ]),
            'categorias' => $this->sistema()->categoriasInsumo(),
            'unidades' => $this->sistema()->unidadesInsumo(),
            'productos' => $this->productos(),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $this->validar($request);
        // El alta no pide código: se arma con el nombre.
        $data['codigo'] ??= Insumo::codigoPara($data['nombre']);
        $insumo = Insumo::create($data);
        $insumo->productos()->sync($data['productos'] ?? []);
        $this->guardarConsumos($insumo, $data);
        $this->toast('Insumo creado.');

        return back();
    }

    public function update(Request $request, Insumo $insumo): RedirectResponse
    {
        $data = $this->validar($request, $insumo);
        $insumo->update($data);
        if (array_key_exists('productos', $data)) {
            $insumo->productos()->sync($data['productos']);
        }
        $this->guardarConsumos($insumo, $data);
        $this->toast('Insumo actualizado.');

        return back();
    }

    public function destroy(Insumo $insumo): RedirectResponse
    {
        $this->borrarODarDeBaja($insumo, 'Insumo');

        return back();
    }

    /** @return array<string, mixed> */
    private function validar(Request $request, ?Insumo $insumo = null): array
    {
        return $request->validate([
            'codigo' => [$insumo ? 'required' : 'nullable', 'string', 'max:10', $this->unico('insumos', 'codigo', $insumo?->id)],
            'nombre' => ['required', 'string', 'max:100'],
            'descripcion' => ['nullable', 'string', 'max:255'],
            'categoria' => ['required', Rule::in($this->sistema()->categoriasInsumo())],
            'unidad' => ['required', Rule::in($this->sistema()->unidadesInsumo())],
            'stock_minimo' => ['nullable', 'numeric', 'min:0', 'max:9999999'],
            // Producto terminado en el que se usa (vacío: en todos).
            'productos' => ['sometimes', 'array'],
            'productos.*' => ['integer', $this->existe('productos')],
            'activo' => ['boolean'],
            // Descuento automático (opcional): cuánto lleva cada cajón o paquete de cada producto. Vacío: no descuenta.
            'descuento_automatico' => ['boolean'],
            'consumos' => ['sometimes', 'array'],
            'consumos.*.producto_id' => ['required', 'integer', $this->existe('productos')],
            'consumos.*.cantidad' => ['nullable', 'numeric', 'min:0', 'max:100000'],
        ], ['consumos.*.cantidad.min' => 'La cantidad no puede ser negativa.']);
    }

    /** @param array{consumos?: list<array{producto_id: int|string, cantidad?: float|int|string|null}>} $data validado en validar() */
    private function guardarConsumos(Insumo $insumo, array $data): void
    {
        if (! array_key_exists('consumos', $data)) {
            return;
        }

        // Solo los productos con una cantidad mayor a cero: vacío o cero es "este producto no lo usa".
        $insumo->consumos()->sync(collect($data['consumos'])
            ->mapWithKeys(fn (array $c) => [(int) $c['producto_id'] => (float) ($c['cantidad'] ?? 0)])
            ->filter(fn (float $cantidad) => $cantidad > 0)
            ->map(fn (float $cantidad) => ['cantidad' => $cantidad])
            ->all());
    }
}
