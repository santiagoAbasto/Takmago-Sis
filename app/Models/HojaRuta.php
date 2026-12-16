<?php

namespace App\Models;

use App\Models\Concerns\DelSistema;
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
 * @property string $estado armada | despachada | cancelada
 * @property int $created_by
 * @property array{paradas: list<int|null>, geometria: list<array{float, float}>, cortes: list<int>, tramos: list<array{metros: int, segundos: int}>, motor: 'osrm'|'recta', calculada: string}|null $ruta recorrido por calles (null: sin calcular; ver App\Support\Ruteo)
 * @property list<array{tramo: int, lat: float, lng: float}>|null $desvios puntos por los que tiene que pasar cada tramo
 * @property-read Deposito $deposito
 */
#[Table('hojas_ruta')]
#[Fillable(['fecha', 'deposito_id', 'chofer_id', 'camion', 'estado', 'ruta', 'desvios', 'created_by'])]
class HojaRuta extends Model
{
    use DelSistema;

    protected function casts(): array
    {
        return ['fecha' => 'date:Y-m-d', 'ruta' => 'array', 'desvios' => 'array'];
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
