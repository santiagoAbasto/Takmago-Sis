<?php

namespace App\Http\Controllers;

use App\Enums\Sistema;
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
use Illuminate\Validation\Rules\Unique;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use RuntimeException;
use Symfony\Component\HttpFoundation\StreamedResponse;

abstract class Controller
{
    /** Tablas con columna `sistema` (modelos con DelSistema): las reglas exists/unique se limitan al sistema actual. */
    private const DEL_SISTEMA = ['productos', 'clientes', 'depositos', 'insumos', 'pedidos', 'pedido_items', 'hojas_ruta', 'stock_movimientos', 'insumo_movimientos', 'pallet_salidas'];

    protected function sistema(): Sistema
    {
        return Sistema::actual() ?? throw new RuntimeException('Esta acción corre dentro de un sistema (/{sistema}/...).');
    }

    /** Existe en el sistema actual: un id de otro sistema no vale. */
    protected function existe(string $tabla, string $columna = 'id'): Exists
    {
        return $this->delSistema(Rule::exists($tabla, $columna), $tabla);
    }

    /** No se repite dentro del sistema actual (en otro sistema puede haber uno igual). */
    protected function unico(string $tabla, string $columna, ?int $ignorar = null): Unique
    {
        return $this->delSistema(Rule::unique($tabla, $columna)->ignore($ignorar), $tabla);
    }

    /**
     * @template T of Exists|Unique
     *
     * @param  T  $regla
     * @return T
     */
    private function delSistema(Exists|Unique $regla, string $tabla): Exists|Unique
    {
        return match (true) {
            // Un cliente compartido vale en todos los sistemas.
            $tabla === 'clientes' => $regla->where(fn ($q) => $q->where('sistema', $this->sistema()->value)->orWhere('compartido', true)),
            in_array($tabla, self::DEL_SISTEMA, true) => $regla->where('sistema', $this->sistema()->value),
            default => $regla,
        };
    }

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

        return $this->existe($tabla)->where(fn ($q) => $q->where('activo', true)->orWhereIn('id', $actuales));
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
            ->get(['id', 'codigo', 'nombre', 'descripcion', 'categoria', 'medida', 'cajones_por_pallet', 'maples_por_cajon', 'stock_minimo']);
    }

    /** Recyclamen produce y despacha desde un solo lugar: ese depósito se usa sin preguntar. */
    protected function depositoUnico(): ?Deposito
    {
        return $this->sistema()->multiDeposito() ? null : Deposito::query()->where('activo', true)->orderBy('id')->first();
    }

    /** @return Collection<int, Deposito> */
    protected function depositos(): Collection
    {
        return Deposito::query()->where('activo', true)->orderBy('id')->get(['id', 'nombre', 'tipo']);
    }

    /**
     * Choferes con acceso a la hoja de ruta de este sistema.
     *
     * @return Collection<int, User>
     */
    protected function choferes(): Collection
    {
        return User::query()->where('activo', true)->conAccesoA($this->sistema(), 'hoja_ruta')
            ->whereHas('role', fn ($q) => $q->where('es_chofer', true))
            ->orderBy('name')->get(['id', 'name']);
    }

    /**
     * Quienes pueden tomar pedidos en este sistema.
     *
     * @return Collection<int, User>
     */
    protected function vendedores(): Collection
    {
        return User::query()->where('activo', true)->conAccesoA($this->sistema(), 'pedidos')
            ->whereHas('role', fn ($q) => $q->where('es_chofer', false))
            ->orderBy('name')->get(['id', 'name']);
    }
}
