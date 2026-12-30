<?php

namespace App\Models;

use App\Models\Concerns\DelSistema;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Un pallet escaneado que salió, entero o en parte: a un pedido o del stock general (con su ajuste).
 *
 * @property int $id
 * @property int $stock_movimiento_id la producción que armó el pallet
 * @property int $orden cuál de los pallets de esa producción (el 1 de "285-1")
 * @property int $cajones cuánto salió, en la unidad de conteo
 * @property int $agregados cuánto de eso no estaba pedido y se le sumó al pedido
 * @property int|null $pedido_id
 * @property int|null $ajuste_id
 * @property int|null $user_id
 * @property Carbon $created_at
 * @property-read string $codigo
 * @property-read StockMovimiento $produccion
 * @property-read Pedido|null $pedido
 * @property-read StockMovimiento|null $ajuste
 * @property-read User|null $user
 */
#[Fillable(['stock_movimiento_id', 'orden', 'cajones', 'agregados', 'pedido_id', 'ajuste_id', 'user_id'])]
class PalletSalida extends Model
{
    use DelSistema;

    /** @var list<string> */
    protected $appends = ['codigo'];

    protected function casts(): array
    {
        return ['orden' => 'integer', 'cajones' => 'integer', 'agregados' => 'integer'];
    }

    public function getCodigoAttribute(): string
    {
        return "{$this->stock_movimiento_id}-{$this->orden}";
    }

    /** @return BelongsTo<StockMovimiento, $this> */
    public function produccion(): BelongsTo
    {
        return $this->belongsTo(StockMovimiento::class, 'stock_movimiento_id');
    }

    /** @return BelongsTo<Pedido, $this> */
    public function pedido(): BelongsTo
    {
        return $this->belongsTo(Pedido::class);
    }

    /** @return BelongsTo<StockMovimiento, $this> */
    public function ajuste(): BelongsTo
    {
        return $this->belongsTo(StockMovimiento::class, 'ajuste_id');
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
