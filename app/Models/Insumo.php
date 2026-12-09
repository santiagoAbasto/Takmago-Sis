<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property int $id
 * @property string $codigo
 * @property string $nombre
 * @property string|null $descripcion
 * @property string $categoria
 * @property string $unidad
 * @property bool $activo
 */
#[Fillable(['codigo', 'nombre', 'descripcion', 'categoria', 'unidad', 'activo'])]
class Insumo extends Model
{
    public const CATEGORIAS = ['Maples', 'Cajas y estuches', 'Embalaje', 'Tintas y etiquetas', 'Marbetes'];

    public const UNIDADES = ['pallets', 'unidades', 'paquetes', 'cajas'];

    protected function casts(): array
    {
        return ['activo' => 'boolean'];
    }

    /** @return HasMany<InsumoMovimiento, $this> */
    public function movimientos(): HasMany
    {
        return $this->hasMany(InsumoMovimiento::class);
    }
}
