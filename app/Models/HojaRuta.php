<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Table;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property Carbon $fecha
 * @property int $deposito_id
 * @property int|null $chofer_id
 * @property string|null $camion
 * @property string $estado
 * @property int $created_by
 * @property-read Deposito $deposito
 */
#[Table('hojas_ruta')]
#[Fillable(['fecha', 'deposito_id', 'chofer_id', 'camion', 'estado', 'created_by'])]
class HojaRuta extends Model
{
    protected function casts(): array
    {
        return ['fecha' => 'date:Y-m-d'];
    }

    /** @return HasMany<Pedido, $this> */
    public function pedidos(): HasMany
    {
        return $this->hasMany(Pedido::class)->orderBy('orden_ruta');
    }

    /** @return BelongsTo<Deposito, $this> */
    public function deposito(): BelongsTo
    {
        return $this->belongsTo(Deposito::class);
    }

    /** @return BelongsTo<User, $this> */
    public function chofer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'chofer_id');
    }

    /** @return BelongsTo<User, $this> */
    public function creador(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
