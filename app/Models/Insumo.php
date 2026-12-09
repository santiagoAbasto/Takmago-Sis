<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['codigo', 'nombre', 'descripcion', 'categoria', 'unidad', 'activo'])]
class Insumo extends Model
{
    public const CATEGORIAS = ['Maples', 'Cajas y estuches', 'Embalaje', 'Tintas y etiquetas', 'Marbetes'];

    public const UNIDADES = ['pallets', 'unidades', 'paquetes', 'cajas'];

    protected function casts(): array
    {
        return ['activo' => 'boolean'];
    }

    public function movimientos(): HasMany
    {
        return $this->hasMany(InsumoMovimiento::class);
    }
}
