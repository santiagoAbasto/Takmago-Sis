<?php

namespace App\Models;

use App\Models\Concerns\DelSistema;
use Illuminate\Database\Eloquent\Attributes\Fillable;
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
 */
#[Fillable(['nombre', 'tipo', 'direccion', 'localidad', 'provincia', 'horario_desde', 'horario_hasta', 'lat', 'lng', 'activo'])]
class Cliente extends Model
{
    use DelSistema;

    protected function casts(): array
    {
        return ['activo' => 'boolean', 'lat' => 'float', 'lng' => 'float'];
    }

    /** @return HasMany<Pedido, $this> */
    public function pedidos(): HasMany
    {
        return $this->hasMany(Pedido::class);
    }
}
