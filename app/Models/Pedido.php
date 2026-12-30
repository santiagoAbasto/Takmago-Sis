<?php

namespace App\Models;

use App\Models\Concerns\DelSistema;
use App\Support\Stock;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property Carbon $fecha
 * @property Carbon $fecha_entrega
 * @property int $cliente_id
 * @property int $vendedor_id
 * @property int|null $chofer_id
 * @property string|null $camion
 * @property string $estado
 * @property string|null $lugar_entrega
 * @property string|null $observaciones
 * @property int|null $hoja_ruta_id
 * @property int|null $orden_ruta
 * @property int $created_by
 * @property-read Cliente $cliente
 * @property-read User $vendedor
 * @property-read User|null $chofer
 * @property-read HojaRuta|null $hojaRuta
 */
#[Fillable(['fecha', 'fecha_entrega', 'cliente_id', 'vendedor_id', 'chofer_id', 'camion', 'estado', 'lugar_entrega', 'observaciones', 'hoja_ruta_id', 'orden_ruta', 'created_by'])]
class Pedido extends Model
{
    use DelSistema, SoftDeletes;

    public const ESTADOS = [
        'pendiente' => 'Pendiente',
        'en_preparacion' => 'En preparación',
        'para_despachar' => 'Listo para entregar',
        'en_camino' => 'En camino',
        'entregado' => 'Finalizado',
        'cancelado' => 'Cancelado',
    ];

    /** Todavía están en el depósito: sus productos se pueden cambiar. */
    public const EN_DEPOSITO = ['pendiente', 'en_preparacion', 'para_despachar'];

    /** Ya salieron del depósito: sus productos quedan fijos y el pedido no se borra. */
    public const SALIERON = ['en_camino', 'entregado'];

    /** Descuentan stock desde que se cargan: todos menos los cancelados. */
    public const DESCUENTAN = [...self::EN_DEPOSITO, ...self::SALIERON];

    /**
     * A qué estados se puede pasar desde cada uno (incluido quedarse igual).
     * Cancelar se puede siempre, con motivo: si ya había salido, el stock vuelve al depósito.
     * Un pedido entregado solo puede volver a "en camino" (para corregir un error de carga) o cancelarse.
     */
    public const TRANSICIONES = [
        'pendiente' => [...self::EN_DEPOSITO, ...self::SALIERON, 'cancelado'],
        'en_preparacion' => [...self::EN_DEPOSITO, ...self::SALIERON, 'cancelado'],
        'para_despachar' => [...self::EN_DEPOSITO, ...self::SALIERON, 'cancelado'],
        'en_camino' => ['para_despachar', 'en_camino', 'entregado', 'cancelado'],
        'entregado' => ['en_camino', 'entregado', 'cancelado'],
        'cancelado' => ['pendiente', 'cancelado'],
    ];

    protected function casts(): array
    {
        return ['fecha' => 'datetime', 'fecha_entrega' => 'date:Y-m-d'];
    }

    /** @return BelongsTo<Cliente, $this> */
    public function cliente(): BelongsTo
    {
        return $this->belongsTo(Cliente::class);
    }

    /** @return BelongsTo<User, $this> */
    public function vendedor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'vendedor_id');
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

    /** @return BelongsTo<HojaRuta, $this> */
    public function hojaRuta(): BelongsTo
    {
        return $this->belongsTo(HojaRuta::class);
    }

    /** @return HasMany<PedidoItem, $this> */
    public function items(): HasMany
    {
        return $this->hasMany(PedidoItem::class);
    }

    /** @return HasMany<StockMovimiento, $this> */
    public function movimientos(): HasMany
    {
        return $this->hasMany(StockMovimiento::class);
    }

    /**
     * Pallets escaneados para este pedido.
     *
     * @return HasMany<PalletSalida, $this>
     */
    public function pallets(): HasMany
    {
        return $this->hasMany(PalletSalida::class);
    }

    /**
     * Cancelaciones y eliminación, con quién y por qué (el más nuevo primero).
     *
     * @return HasMany<PedidoHistorial, $this>
     */
    public function historial(): HasMany
    {
        return $this->hasMany(PedidoHistorial::class)->latest('id');
    }

    /**
     * Cancela el pedido y anota quién fue y por qué. Sale de su hoja de ruta y, si ya había salido, el stock
     * vuelve al depósito. Se llama dentro de una transacción.
     */
    public function anular(string $accion, string $motivo, ?int $userId): void
    {
        $this->fill(['estado' => 'cancelado', 'hoja_ruta_id' => null, 'orden_ruta' => null])->save();
        // Los pallets que se le habían escaneado vuelven a estar en el depósito.
        $this->pallets()->delete();
        $this->syncStock($userId);
        $this->historial()->create(['user_id' => $userId, 'accion' => $accion, 'motivo' => $motivo]);
    }

    public function puedePasarA(string $estado): bool
    {
        return in_array($estado, self::TRANSICIONES[$this->getOriginal('estado') ?? 'pendiente'] ?? [], true);
    }

    /** Ya salió del depósito: sus productos y cantidades no se tocan más. */
    public function salio(): bool
    {
        return in_array($this->getOriginal('estado'), self::SALIERON, true);
    }

    /**
     * Rehace la salida de stock del pedido según su estado. El pedido descuenta desde que se carga (todos los
     * estados menos cancelado), aunque no alcance: queda con faltante (Stock::faltantes) para que el administrador
     * decida qué hacer. Cada producto sale del lote del vencimiento que se eligió; sin vencimiento, del más viejo.
     * Se llama dentro de una transacción, después de guardar el pedido.
     */
    public function syncStock(?int $userId = null): void
    {
        $this->movimientos()->delete();

        if (! in_array($this->estado, self::DESCUENTAN, true)) {
            return;
        }

        foreach ($this->items()->get() as $item) {
            $this->movimientos()->create([
                'producto_id' => $item->producto_id,
                'deposito_id' => $item->deposito_id,
                'fecha_produccion' => $this->fecha_entrega,
                'lote' => $item->vencimiento ? Stock::loteQueVence($item->vencimiento->toDateString()) : null,
                'cajones' => -$item->cajones,
                'tipo' => 'pedido',
                'user_id' => $userId,
            ]);
        }
    }
}
