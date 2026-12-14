<?php

namespace App\Models;

use App\Enums\Sistema;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property int $id
 * @property string $nombre
 * @property Sistema|null $sistema sistema del rol; null: todos (Administrador). Los roles de un sistema no se ven ni entran en otro.
 * @property array<string, mixed> $permisos { usuarios, roles, avicola: { seccion: nivel }, recyclamen: {...} }
 * @property bool $es_chofer
 * @property int|null $users_count
 */
#[Fillable(['nombre', 'sistema', 'permisos', 'es_chofer'])]
class Role extends Model
{
    public const NIVELES = ['editar', 'ver', 'ninguno'];

    protected function casts(): array
    {
        return ['permisos' => 'array', 'es_chofer' => 'boolean', 'sistema' => Sistema::class];
    }

    /**
     * Roles que se ven y se asignan en un sistema: los suyos y los de todos.
     *
     * @param  Builder<self>  $query
     */
    #[Scope]
    protected function visiblesEn(Builder $query, Sistema $sistema): void
    {
        $query->where(fn ($q) => $q->whereNull('sistema')->orWhere('sistema', $sistema->value));
    }

    /** @return HasMany<User, $this> */
    public function users(): HasMany
    {
        return $this->hasMany(User::class);
    }

    /**
     * Nivel en una sección. Usuarios y Roles son globales; el resto se mira en el sistema dado o en el actual.
     * Una sección que el sistema no tiene (Depósitos en Recyclamen) no se puede usar.
     */
    public function nivel(string $seccion, ?Sistema $sistema = null): string
    {
        $sistema ??= Sistema::actual();

        // Un rol de un sistema no entra a los otros, ni siquiera a sus Usuarios y Roles.
        if ($this->sistema && $sistema && $this->sistema !== $sistema) {
            return 'ninguno';
        }

        if (isset(Sistema::GLOBALES[$seccion])) {
            return $this->permisos[$seccion] ?? 'ninguno';
        }

        if (! $sistema || ! isset($sistema->secciones()[$seccion])) {
            return 'ninguno';
        }

        return $this->permisos[$sistema->value][$seccion] ?? 'ninguno';
    }

    /**
     * Los permisos del rol en un sistema, planos: { seccion: nivel }, globales incluidas.
     *
     * @return array<string, string>
     */
    public function permisosEn(Sistema $sistema): array
    {
        return array_map(fn ($seccion) => $this->nivel($seccion, $sistema), array_combine(array_keys($sistema->secciones()), array_keys($sistema->secciones())));
    }

    /**
     * Reemplaza los permisos de un sistema (y los globales) sin tocar los de los otros sistemas.
     *
     * @param  array<string, string>  $plano
     * @return array<string, mixed>
     */
    public function conPermisosEn(Sistema $sistema, array $plano): array
    {
        return self::plano($sistema, $plano, $this->permisos ?? self::todo('ninguno'));
    }

    /**
     * El mismo nivel en todo, en todos los sistemas.
     *
     * @return array<string, mixed>
     */
    public static function todo(string $nivel): array
    {
        $permisos = array_fill_keys(array_keys(Sistema::GLOBALES), $nivel);

        foreach (Sistema::cases() as $sistema) {
            $permisos[$sistema->value] = array_fill_keys(array_keys(array_diff_key($sistema->secciones(), Sistema::GLOBALES)), $nivel);
        }

        return $permisos;
    }

    /**
     * Arma los permisos guardados a partir de los de un sistema escritos planos. Lo que no se nombra queda como en $base.
     *
     * @param  array<string, string>  $plano
     * @param  array<string, mixed>|null  $base
     * @return array<string, mixed>
     */
    public static function plano(Sistema $sistema, array $plano, ?array $base = null): array
    {
        $permisos = $base ?? self::todo('ninguno');
        $secciones = $sistema->secciones();

        foreach ($plano as $seccion => $nivel) {
            if (isset(Sistema::GLOBALES[$seccion])) {
                $permisos[$seccion] = $nivel;
            } elseif (isset($secciones[$seccion])) {
                $permisos[$sistema->value][$seccion] = $nivel;
            }
        }

        return $permisos;
    }

    /**
     * Todas las secciones de un sistema con el mismo nivel, planas (como las manda la matriz de Roles).
     *
     * @return array<string, string>
     */
    public static function todoEn(Sistema $sistema, string $nivel): array
    {
        return array_fill_keys(array_keys($sistema->secciones()), $nivel);
    }
}
