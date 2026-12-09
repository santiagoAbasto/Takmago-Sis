<?php

namespace App\Http\Controllers\Avicola;

use App\Http\Controllers\Controller;
use App\Models\Insumo;
use App\Models\InsumoMovimiento;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class IngresoInsumoController extends Controller
{
    public function create(Request $request): Response
    {
        return Inertia::render('avicola/ingreso-insumos/create', [
            'insumos' => Insumo::query()->where('activo', true)->orderBy('id')->get(['id', 'codigo', 'nombre', 'categoria', 'unidad']),
            'categorias' => Insumo::CATEGORIAS,
            'depositos' => $this->depositos(),
            'defaults' => ['deposito_id' => $request->user()->deposito_id],
            'historial' => InsumoMovimiento::query()->where('tipo', '!=', 'ajuste')->count(),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'insumo_id' => ['required', Rule::exists('insumos', 'id')],
            'deposito_id' => ['required', Rule::exists('depositos', 'id')],
            'tipo' => ['required', 'in:ingreso,consumo'],
            'cantidad' => ['required', 'numeric', 'gt:0', 'max:1000000'],
        ], ['insumo_id.required' => 'Elegí el insumo.', 'deposito_id.required' => 'Elegí el depósito.']);

        InsumoMovimiento::create([
            ...$data,
            'cantidad' => $data['tipo'] === 'consumo' ? -$data['cantidad'] : $data['cantidad'],
            'user_id' => $request->user()->id,
        ]);
        $this->toast($data['tipo'] === 'consumo' ? 'Consumo descontado del stock.' : 'Ingreso sumado al stock.');

        return back();
    }

    public function index(): Response
    {
        return Inertia::render('avicola/ingreso-insumos/index', [
            'movimientos' => InsumoMovimiento::query()->where('tipo', '!=', 'ajuste')
                ->with(['insumo:id,codigo,nombre,unidad', 'deposito:id,nombre', 'user:id,name'])
                ->latest()->paginate(20),
        ]);
    }
}
