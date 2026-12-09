<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['producto_id', 'deposito_id', 'cajones', 'vencimiento'])]
class PedidoItem extends Model
{
    protected function casts(): array
    {
        return ['cajones' => 'integer', 'vencimiento' => 'date:Y-m-d'];
    }

    public function producto(): BelongsTo
    {
        return $this->belongsTo(Producto::class);
    }

    public function deposito(): BelongsTo
    {
        return $this->belongsTo(Deposito::class);
    }
}
