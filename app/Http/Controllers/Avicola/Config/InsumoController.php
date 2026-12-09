<?php

namespace App\Http\Controllers\Avicola\Config;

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
        return Inertia::render('avicola/config/insumos', [
            'insumos' => Insumo::query()->orderBy('id')->get(),
            'categorias' => Insumo::CATEGORIAS,
            'unidades' => Insumo::UNIDADES,
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        Insumo::create($this->validar($request));
        $this->toast('Insumo creado.');

        return back();
    }

    public function update(Request $request, Insumo $insumo): RedirectResponse
    {
        $insumo->update($this->validar($request, $insumo));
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
            'codigo' => ['required', 'string', 'max:10', Rule::unique('insumos')->ignore($insumo)],
            'nombre' => ['required', 'string', 'max:100'],
            'descripcion' => ['nullable', 'string', 'max:255'],
            'categoria' => ['required', Rule::in(Insumo::CATEGORIAS)],
            'unidad' => ['required', Rule::in(Insumo::UNIDADES)],
            'activo' => ['boolean'],
        ]);
    }
}
