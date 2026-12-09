<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

#[Fillable(['nombre', 'tipo', 'direccion', 'localidad', 'lat', 'lng', 'activo'])]
class Deposito extends Model
{
    public const TIPOS = ['productivo' => 'Productivo', 'venta' => 'Venta al público', 'deposito' => 'Depósito'];

    protected function casts(): array
    {
        return ['activo' => 'boolean', 'lat' => 'float', 'lng' => 'float'];
    }
}
