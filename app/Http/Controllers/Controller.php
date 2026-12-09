<?php

namespace App\Http\Controllers;

use App\Models\Deposito;
use App\Models\Producto;
use App\Models\User;
use Closure;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Exists;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use RuntimeException;
use Symfony\Component\HttpFoundation\StreamedResponse;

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

    /** Existe y está activo. Los ids que el registro ya tenía se aceptan aunque se hayan dado de baja después. */
    protected function activo(string $tabla, mixed ...$actuales): Exists
    {
        $actuales = array_values(array_filter($actuales, fn ($id) => $id !== null));

        return Rule::exists($tabla, 'id')->where(fn ($q) => $q->where('activo', true)->orWhereIn('id', $actuales));
    }

    /**
     * Aplica el cambio solo si sigue habiendo alguien activo que administre Usuarios y Roles.
     * Así nadie deja el sistema sin administrador.
     */
    protected function sinPerderAdmin(Closure $cambio): bool
    {
        try {
            DB::transaction(function () use ($cambio) {
                $cambio();

                if (! User::administradores()->exists()) {
                    throw ValidationException::withMessages(['activo' => 'Tiene que quedar al menos un usuario activo que pueda editar Usuarios y Roles.']);
                }
            });
        } catch (ValidationException $e) {
            $this->toast($e->getMessage(), 'error');

            return false;
        }

        return true;
    }

    /**
     * CSV para Excel en español: separado por punto y coma, con BOM para que respete las tildes.
     * Los textos que empiezan con = + - @ se escapan para que Excel no los ejecute como fórmula.
     *
     * @param  list<string>  $encabezado
     * @param  iterable<array<int, mixed>>  $filas
     */
    protected function csv(string $archivo, array $encabezado, iterable $filas): StreamedResponse
    {
        return response()->streamDownload(function () use ($encabezado, $filas) {
            $out = fopen('php://output', 'w') ?: throw new RuntimeException('No se pudo escribir el CSV.');
            fwrite($out, "\u{FEFF}");
            fputcsv($out, $encabezado, ';');

            foreach ($filas as $fila) {
                fputcsv($out, array_map(fn ($v) => is_string($v) && preg_match('/^[=+\-@\t\r]/', $v) ? "'".$v : $v, $fila), ';');
            }

            fclose($out);
        }, $archivo, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /** @return Collection<int, Producto> */
    protected function productos(): Collection
    {
        return Producto::query()->where('activo', true)->orderBy('orden')->orderBy('codigo')
            ->get(['id', 'codigo', 'nombre', 'descripcion', 'categoria', 'cajones_por_pallet', 'maples_por_cajon']);
    }

    /** @return Collection<int, Deposito> */
    protected function depositos(): Collection
    {
        return Deposito::query()->where('activo', true)->orderBy('id')->get(['id', 'nombre', 'tipo']);
    }

    /** @return Collection<int, User> */
    protected function choferes(): Collection
    {
        return User::query()->where('activo', true)
            ->whereHas('role', fn ($q) => $q->where('es_chofer', true))
            ->orderBy('name')->get(['id', 'name']);
    }

    /** @return Collection<int, User> */
    protected function vendedores(): Collection
    {
        return User::query()->where('activo', true)
            ->whereHas('role', fn ($q) => $q->where('es_chofer', false))
            ->orderBy('name')->get(['id', 'name']);
    }
}
