<?php

namespace App\Http\Controllers\Sistema\Config;

use App\Http\Controllers\Controller;
use App\Models\Producto;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class ProductoController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('sistema/config/productos', [
            'productos' => Producto::query()->orderBy('orden')->orderBy('codigo')->get(),
            'categorias' => $this->sistema()->categoriasProducto(),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        Producto::create($this->validar($request));
        $this->toast('Producto creado.');

        return back();
    }

    public function update(Request $request, Producto $producto): RedirectResponse
    {
        $producto->update($this->validar($request, $producto));
        $this->toast('Producto actualizado.');

        return back();
    }

    public function destroy(Producto $producto): RedirectResponse
    {
        $this->borrarODarDeBaja($producto, 'Producto');

        return back();
    }

    /** @return array<string, mixed> */
    private function validar(Request $request, ?Producto $producto = null): array
    {
        $data = $request->validate([
            'codigo' => ['required', 'string', 'max:10', $this->unico('productos', 'codigo', $producto?->id)],
            'nombre' => ['required', 'string', 'max:100'],
            'descripcion' => ['nullable', 'string', 'max:255'],
            'categoria' => ['required', Rule::in(array_keys($this->sistema()->categoriasProducto()))],
            'medida' => ['nullable', 'string', 'max:10'],
            'cajones_por_pallet' => ['nullable', 'integer', 'min:1', 'max:500'],
            'maples_por_cajon' => ['nullable', 'integer', 'min:1', 'max:500'],
            // En bultos (cajones o paquetes): por debajo avisa que hay que reponer.
            'stock_minimo' => ['nullable', 'integer', 'min:0', 'max:1000000'],
            'orden' => ['nullable', 'integer', 'min:0', 'max:999'],
            'activo' => ['boolean'],
        ]);
        // El formulario de alta manda el orden vacío y la columna no acepta null.
        $data['orden'] ??= $producto->orden ?? 0;

        return $data;
    }
}
