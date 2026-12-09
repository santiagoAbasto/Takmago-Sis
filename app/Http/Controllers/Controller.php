<?php

namespace App\Http\Controllers;

use App\Models\Deposito;
use App\Models\Producto;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\QueryException;
use Illuminate\Support\Collection;
use Inertia\Inertia;

abstract class Controller
{
    protected function toast(string $message, string $type = 'success'): void
    {
        Inertia::flash('toast', ['type' => $type, 'message' => $message]);
    }

    /** Borra; si otros registros lo usan (pedidos, movimientos), lo da de baja para no perder historia. */
    protected function borrarODarDeBaja(Model $model, string $nombre): void
    {
        try {
            $model->delete();
            $this->toast("{$nombre} eliminado.");
        } catch (QueryException) {
            $model->update(['activo' => false]);
            $this->toast("{$nombre} tiene movimientos: quedó inactivo en lugar de borrarse.", 'info');
        }
    }

    protected function productos(): Collection
    {
        return Producto::query()->where('activo', true)->orderBy('orden')->orderBy('codigo')
            ->get(['id', 'codigo', 'nombre', 'descripcion', 'categoria', 'cajones_por_pallet', 'maples_por_cajon']);
    }

    protected function depositos(): Collection
    {
        return Deposito::query()->where('activo', true)->orderBy('id')->get(['id', 'nombre', 'tipo']);
    }

    protected function choferes(): Collection
    {
        return User::query()->where('activo', true)
            ->whereHas('role', fn ($q) => $q->where('es_chofer', true))
            ->orderBy('name')->get(['id', 'name']);
    }
}
