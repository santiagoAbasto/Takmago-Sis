<?php

namespace App\Models\Concerns;

use App\Enums\Sistema;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/**
 * El registro pertenece a un sistema (Avícola, Recyclamen): dentro de uno solo se ven y se crean los suyos.
 * Fuera de un sistema (consola, seeders sin Sistema::usar) no se filtra y la base completa la columna con 'avicola'.
 *
 * @property Sistema $sistema
 */
trait DelSistema
{
    public static function bootDelSistema(): void
    {
        static::addGlobalScope('sistema', function (Builder $query) {
            if ($sistema = Sistema::actual()) {
                // Calificada: estas consultas se cruzan con joins entre tablas que tienen la misma columna.
                $query->where($query->qualifyColumn('sistema'), $sistema->value);
            }
        });

        static::creating(function (Model $model) {
            if (! $model->getAttribute('sistema') && $sistema = Sistema::actual()) {
                $model->setAttribute('sistema', $sistema);
            }
        });
    }

    public function initializeDelSistema(): void
    {
        $this->mergeCasts(['sistema' => Sistema::class]);
    }
}
