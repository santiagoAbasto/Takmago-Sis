<?php

namespace App\Models;

use App\Models\Concerns\DelSistema;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $insumo_id
 * @property int $deposito_id
 * @property float $cantidad
 * @property string $tipo
 * @property int|null $user_id
 * @property int|null $pedido_id Consumo automático de un pedido (Avícola).
 * @property int|null $stock_movimiento_id Consumo automático de una producción (Recyclamen).
 * @property Carbon $created_at
 * @property-read Insumo $insumo
 * @property-read Deposito $deposito
 * @property-read User|null $user
 * @property-read Pedido|null $pedido
 */
#[Fillable(['insumo_id', 'deposito_id', 'cantidad', 'tipo', 'user_id', 'pedido_id', 'stock_movimiento_id', 'created_at'])]
class InsumoMovimiento extends Model
{
    use DelSistema;

    protected function casts(): array
    {
        return ['cantidad' => 'float'];
    }

    /** @return BelongsTo<Insumo, $this> */
    public function insumo(): BelongsTo
    {
        return $this->belongsTo(Insumo::class);
    }

    /** @return BelongsTo<Deposito, $this> */
    public function deposito(): BelongsTo
    {
        return $this->belongsTo(Deposito::class);
    }

    /** @return BelongsTo<Pedido, $this> */
    public function pedido(): BelongsTo
    {
        return $this->belongsTo(Pedido::class);
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
