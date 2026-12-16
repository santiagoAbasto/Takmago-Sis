<?php

namespace App\Models;

use App\Enums\Sistema;
use App\Models\Concerns\DelSistema;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property int $id
 * @property string $nombre
 * @property string|null $tipo
 * @property string|null $direccion
 * @property string|null $localidad
 * @property string|null $provincia
 * @property string|null $horario_desde
 * @property string|null $horario_hasta
 * @property float|null $lat
 * @property float|null $lng
 * @property bool $activo
 * @property bool $compartido se ve y se usa en todos los sistemas, no solo en el suyo
 */
#[Fillable(['nombre', 'tipo', 'direccion', 'localidad', 'provincia', 'horario_desde', 'horario_hasta', 'lat', 'lng', 'activo', 'compartido'])]
class Cliente extends Model
{
    use DelSistema;

    protected static function booted(): void
    {
        // Reemplaza el filtro de DelSistema (mismo nombre): un cliente compartido se ve en todos los sistemas.
        static::addGlobalScope('sistema', function (Builder $query) {
            if ($sistema = Sistema::actual()) {
                $query->where(fn ($q) => $q->where($query->qualifyColumn('sistema'), $sistema->value)->orWhere($query->qualifyColumn('compartido'), true));
            }
        });
    }

    protected function casts(): array
    {
        return ['activo' => 'boolean', 'compartido' => 'boolean', 'lat' => 'float', 'lng' => 'float'];
    }

    /** @return HasMany<Pedido, $this> */
    public function pedidos(): HasMany
    {
        return $this->hasMany(Pedido::class);
    }
}
