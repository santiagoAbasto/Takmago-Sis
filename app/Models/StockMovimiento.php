<?php

namespace App\Models;

use App\Models\Concerns\DelSistema;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $producto_id
 * @property int $deposito_id
 * @property Carbon $fecha_produccion
 * @property Carbon|null $lote fecha de producción del lote del que sale (una salida que eligió vencimiento)
 * @property int $cajones
 * @property int|null $saldo_anterior cuánto había antes de un ajuste (en el lote o, sin lotes, en el depósito)
 * @property string $tipo
 * @property string|null $motivo por qué se hizo un ajuste
 * @property string|null $turno
 * @property int|null $user_id
 * @property int|null $pedido_id
 * @property Carbon $created_at
 * @property-read Producto $producto
 * @property-read Deposito $deposito
 * @property-read User|null $user
 * @property-read Pedido|null $pedido
 */
#[Fillable(['producto_id', 'deposito_id', 'fecha_produccion', 'lote', 'cajones', 'saldo_anterior', 'tipo', 'motivo', 'turno', 'user_id', 'pedido_id', 'created_at'])]
class StockMovimiento extends Model
{
    use DelSistema;

    protected function casts(): array
    {
        return ['fecha_produccion' => 'date:Y-m-d', 'lote' => 'date:Y-m-d', 'cajones' => 'integer', 'saldo_anterior' => 'integer'];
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

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return BelongsTo<Pedido, $this> */
    public function pedido(): BelongsTo
    {
        return $this->belongsTo(Pedido::class);
    }
}
