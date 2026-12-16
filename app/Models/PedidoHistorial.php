<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Quién canceló o eliminó un pedido, cuándo y por qué.
 *
 * @property int $id
 * @property int $pedido_id
 * @property int|null $user_id
 * @property string $accion cancelado | eliminado
 * @property string $motivo
 * @property Carbon $created_at
 * @property-read User|null $user
 */
#[Fillable(['pedido_id', 'user_id', 'accion', 'motivo'])]
class PedidoHistorial extends Model
{
    public const UPDATED_AT = null;

    protected $table = 'pedido_historial';

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
