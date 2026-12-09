<?php

namespace App\Models;

use App\Models\Concerns\DelSistema;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $pedido_id
 * @property int $producto_id
 * @property int $deposito_id
 * @property int $cajones
 * @property Carbon|null $vencimiento
 */
#[Fillable(['producto_id', 'deposito_id', 'cajones', 'vencimiento'])]
class PedidoItem extends Model
{
    use DelSistema;

    protected function casts(): array
    {
        return ['cajones' => 'integer', 'vencimiento' => 'date:Y-m-d'];
    }

    /** @return BelongsTo<Producto, $this> */
    public function producto(): BelongsTo
    {
        return $this->belongsTo(Producto::class);
    }

    /** @return BelongsTo<Deposito, $this> */
    public function deposito(): BelongsTo
    {
        return $this->belongsTo(Deposito::class);
    }
}
