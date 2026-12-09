<?php

namespace App\Http\Controllers\Sistema\Config;

use App\Http\Controllers\Controller;
use App\Models\Deposito;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class DepositoController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('sistema/config/depositos', [
            'depositos' => Deposito::query()->orderBy('id')->get(),
            'tipos' => Deposito::TIPOS,
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        Deposito::create($this->validar($request));
        $this->toast('Depósito creado.');

        return back();
    }

    public function update(Request $request, Deposito $deposito): RedirectResponse
    {
        $deposito->update($this->validar($request, $deposito));
        $this->toast('Depósito actualizado.');

        return back();
    }

    public function destroy(Deposito $deposito): RedirectResponse
    {
        $this->borrarODarDeBaja($deposito, 'Depósito');

        return back();
    }

    /** @return array<string, mixed> */
    private function validar(Request $request, ?Deposito $deposito = null): array
    {
        return $request->validate([
            'nombre' => ['required', 'string', 'max:100', $this->unico('depositos', 'nombre', $deposito?->id)],
            'tipo' => ['required', Rule::in(array_keys(Deposito::TIPOS))],
            'direccion' => ['nullable', 'string', 'max:255'],
            'localidad' => ['nullable', 'string', 'max:100'],
            'lat' => ['nullable', 'numeric', 'between:-90,90'],
            'lng' => ['nullable', 'numeric', 'between:-180,180'],
            'activo' => ['boolean'],
        ]);
    }
}
