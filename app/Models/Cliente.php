<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['nombre', 'tipo', 'direccion', 'localidad', 'provincia', 'horario_desde', 'horario_hasta', 'lat', 'lng', 'activo'])]
class Cliente extends Model
{
    protected function casts(): array
    {
        return ['activo' => 'boolean', 'lat' => 'float', 'lng' => 'float'];
    }

    public function pedidos(): HasMany
    {
        return $this->hasMany(Pedido::class);
    }
}
