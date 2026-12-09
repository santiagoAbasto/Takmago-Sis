<?php

namespace App\Http\Controllers\Sistema;

use App\Http\Controllers\Controller;
use App\Models\Insumo;
use App\Models\InsumoMovimiento;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Number;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class IngresoInsumoController extends Controller
{
    public function create(Request $request): Response
    {
        return Inertia::render('sistema/ingreso-insumos/create', [
            'insumos' => Insumo::query()->where('activo', true)->orderBy('id')->get(['id', 'codigo', 'nombre', 'categoria', 'unidad']),
            'categorias' => $this->sistema()->categoriasInsumo(),
            'depositos' => $this->depositos(),
            'defaults' => ['deposito_id' => $this->depositoUnico()->id ?? $request->user()->deposito_id],
            'historial' => InsumoMovimiento::query()->where('tipo', '!=', 'ajuste')->count(),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'insumo_id' => ['required', $this->activo('insumos')],
            'deposito_id' => ['required', $this->activo('depositos')],
            'tipo' => ['required', 'in:ingreso,consumo'],
            'cantidad' => ['required', 'numeric', 'gt:0', 'max:1000000'],
        ], ['insumo_id.required' => 'Elegí el insumo.', 'deposito_id.required' => 'Elegí el depósito.']);

        DB::transaction(function () use ($data, $request) {
            if ($data['tipo'] === 'consumo') {
                // No se consume lo que no hay: el saldo del insumo en ese depósito no queda en negativo.
                $insumo = Insumo::query()->whereKey($data['insumo_id'])->lockForUpdate()->firstOrFail();
                $saldo = round((float) InsumoMovimiento::query()->where('insumo_id', $insumo->id)->where('deposito_id', $data['deposito_id'])->sum('cantidad'), 2);

                if ($saldo < $data['cantidad']) {
                    throw ValidationException::withMessages(['cantidad' => 'No alcanza: en ese depósito quedan '.Number::format($saldo, maxPrecision: 2, locale: 'es_AR')." {$insumo->unidad} de {$insumo->nombre}."]);
                }
            }

            InsumoMovimiento::create([
                ...$data,
                'cantidad' => $data['tipo'] === 'consumo' ? -$data['cantidad'] : $data['cantidad'],
                'user_id' => $request->user()->id,
            ]);
        });
        $this->toast($data['tipo'] === 'consumo' ? 'Consumo descontado del stock.' : 'Ingreso sumado al stock.');

        return back();
    }

    public function index(): Response
    {
        return Inertia::render('sistema/ingreso-insumos/index', [
            'movimientos' => InsumoMovimiento::query()->where('tipo', '!=', 'ajuste')
                ->with(['insumo:id,codigo,nombre,unidad', 'deposito:id,nombre', 'user:id,name'])
                ->latest()->paginate(20),
        ]);
    }
}
