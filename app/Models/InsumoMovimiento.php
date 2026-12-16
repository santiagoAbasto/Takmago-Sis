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
 * @property int|null $stock_movimiento_id producción que generó este consumo automático
 * @property int|null $user_id
 * @property Carbon $created_at
 * @property-read Insumo $insumo
 * @property-read Deposito $deposito
 * @property-read User|null $user
 */
#[Fillable(['insumo_id', 'deposito_id', 'cantidad', 'tipo', 'stock_movimiento_id', 'user_id', 'created_at'])]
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

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
