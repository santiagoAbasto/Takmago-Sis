<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Table;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Table('hojas_ruta')]
#[Fillable(['fecha', 'deposito_id', 'chofer_id', 'camion', 'estado', 'created_by'])]
class HojaRuta extends Model
{
    protected function casts(): array
    {
        return ['fecha' => 'date:Y-m-d'];
    }

    public function pedidos(): HasMany
    {
        return $this->hasMany(Pedido::class)->orderBy('orden_ruta');
    }

    public function deposito(): BelongsTo
    {
        return $this->belongsTo(Deposito::class);
    }

    public function chofer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'chofer_id');
    }

    public function creador(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
