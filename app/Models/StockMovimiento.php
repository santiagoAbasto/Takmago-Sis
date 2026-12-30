<?php

namespace App\Models;

use App\Enums\Sistema;
use App\Models\Concerns\DelSistema;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $producto_id
 * @property int $deposito_id
 * @property Carbon $fecha_produccion
 * @property Carbon|null $lote fecha de producción del lote del que sale (una salida que eligió vencimiento)
 * @property int $cajones
 * @property int|null $por_pallet de cuánto era el pallet cuando se armó (producción)
 * @property int|null $saldo_anterior cuánto había antes de un ajuste (en el lote o, sin lotes, en el depósito)
 * @property string $tipo
 * @property string|null $motivo por qué se hizo un ajuste
 * @property string|null $turno
 * @property string|null $armado_por quién armó el pallet (sale en la etiqueta); quien lo cargó es `user`
 * @property-read string $codigo_dia
 * @property int|null $user_id
 * @property int|null $pedido_id
 * @property Carbon $created_at
 * @property-read Producto $producto
 * @property-read Deposito $deposito
 * @property-read User|null $user
 * @property-read Pedido|null $pedido
 */
#[Fillable(['producto_id', 'deposito_id', 'fecha_produccion', 'lote', 'cajones', 'por_pallet', 'saldo_anterior', 'tipo', 'motivo', 'turno', 'armado_por', 'user_id', 'pedido_id', 'created_at'])]
class StockMovimiento extends Model
{
    use DelSistema;

    protected function casts(): array
    {
        return ['fecha_produccion' => 'date:Y-m-d', 'lote' => 'date:Y-m-d', 'cajones' => 'integer', 'por_pallet' => 'integer', 'saldo_anterior' => 'integer'];
    }

    /** El día en la etiqueta: número de día del año (30/12 = 364). El personal sabe leerlo; el cliente no ve la fecha. */
    public function getCodigoDiaAttribute(): string
    {
        return sprintf('%03d', $this->created_at->dayOfYear);
    }

    /** Cuándo vence lo de esta producción (Avícola), como lo guarda el pedido. */
    public function vence(): ?string
    {
        return ($this->sistema ?? Sistema::Avicola)->vencimientos() ? $this->fecha_produccion->addDays(Sistema::DIAS_VENCIMIENTO)->toDateString() : null;
    }

    /** De cuánto es cada pallet de esta producción, en la unidad de conteo (0: el producto no se arma en pallets). */
    public function porPallet(): int
    {
        return $this->por_pallet ?? $this->producto->cantidad(1, 0);
    }

    /** Pallets completos de esta producción: los que llevan etiqueta. */
    public function pallets(): int
    {
        return $this->tipo === 'produccion' && $this->porPallet() > 0 ? intdiv($this->cajones, $this->porPallet()) : 0;
    }

    /**
     * Lo que ya salió escaneado de sus pallets.
     *
     * @return HasMany<PalletSalida, $this>
     */
    public function salidas(): HasMany
    {
        return $this->hasMany(PalletSalida::class);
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
