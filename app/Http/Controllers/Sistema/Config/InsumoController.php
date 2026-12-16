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
            'insumos' => Insumo::query()->with('productos:id')->orderBy('id')->get()
                ->map(fn (Insumo $i) => [
                    ...$i->only(['id', 'codigo', 'nombre', 'descripcion', 'categoria', 'unidad', 'stock_minimo', 'activo', 'descuento_automatico']),
                    'productos' => $i->productos->pluck('id'),
                    // Cuánto se usa por pallet de cada producto: lo que se descuenta solo.
                    'consumos' => $i->productos->mapWithKeys(fn ($p) => [$p->id => ($v = $p->getRelationValue('pivot')?->getAttribute('por_pallet')) === null ? null : (float) $v]),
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
        $this->asociar(Insumo::create($data), $data);
        $this->toast('Insumo creado.');

        return back();
    }

    public function update(Request $request, Insumo $insumo): RedirectResponse
    {
        $data = $this->validar($request, $insumo);
        $insumo->update($data);
        if (array_key_exists('productos', $data)) {
            $this->asociar($insumo, $data);
        }
        $this->toast('Insumo actualizado.');

        return back();
    }

    public function destroy(Insumo $insumo): RedirectResponse
    {
        $this->borrarODarDeBaja($insumo, 'Insumo');

        return back();
    }

    /**
     * Productos en los que se usa, cada uno con su consumo por pallet (vacío: no se descuenta solo).
     *
     * @param  array<string, mixed>  $data
     */
    private function asociar(Insumo $insumo, array $data): void
    {
        $productos = is_array($data['productos'] ?? null) ? $data['productos'] : [];
        $consumos = is_array($data['consumos'] ?? null) ? $data['consumos'] : [];

        $insumo->productos()->sync(collect($productos)->mapWithKeys(
            fn ($id) => [(int) $id => ['por_pallet' => $consumos[$id] ?? null]],
        )->all());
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
            // Por producto: cuánto se usa por pallet, en la unidad del insumo.
            'consumos' => ['sometimes', 'array'],
            'consumos.*' => ['nullable', 'numeric', 'min:0', 'max:999999'],
            'activo' => ['boolean'],
            // Encendido: al cargar producto terminado se descuenta solo su consumo por pallet.
            'descuento_automatico' => ['boolean'],
        ]);
    }
}
