<?php

namespace App\Http\Controllers\Avicola\Config;

use App\Http\Controllers\Controller;
use App\Models\Cliente;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class ClienteController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('avicola/config/clientes', [
            'clientes' => Cliente::query()->withMax('pedidos as ultimo_pedido', 'fecha')->orderByDesc('activo')->orderBy('nombre')->get(),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        Cliente::create($this->validar($request));
        $this->toast('Cliente creado.');

        return back();
    }

    public function update(Request $request, Cliente $cliente): RedirectResponse
    {
        $cliente->update($this->validar($request));
        $this->toast('Cliente actualizado.');

        return back();
    }

    public function destroy(Cliente $cliente): RedirectResponse
    {
        $this->borrarODarDeBaja($cliente, 'Cliente');

        return back();
    }

    /** @return array<string, mixed> */
    private function validar(Request $request): array
    {
        return $request->validate([
            'nombre' => ['required', 'string', 'max:150'],
            'tipo' => ['nullable', 'string', 'max:100'],
            'direccion' => ['nullable', 'string', 'max:255'],
            'localidad' => ['nullable', 'string', 'max:100'],
            'provincia' => ['nullable', 'string', 'max:100'],
            'horario_desde' => ['nullable', 'date_format:H:i'],
            'horario_hasta' => ['nullable', 'date_format:H:i'],
            'lat' => ['nullable', 'numeric', 'between:-90,90'],
            'lng' => ['nullable', 'numeric', 'between:-180,180'],
            'activo' => ['boolean'],
        ]);
    }
}
