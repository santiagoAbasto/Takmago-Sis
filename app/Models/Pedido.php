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

    /** Todavía están en el depósito: reservan stock pero no lo descuentan. */
    public const RESERVAN = ['pendiente', 'en_preparacion', 'para_despachar'];

    /** Ya salieron del depósito: descuentan stock. */
    public const DESCUENTAN = ['en_camino', 'entregado'];

    /**
     * A qué estados se puede pasar desde cada uno (incluido quedarse igual).
     * Cancelar se puede siempre, con motivo: si ya había salido, el stock vuelve al depósito.
     * Un pedido entregado solo puede volver a "en camino" (para corregir un error de carga) o cancelarse.
     */
    public const TRANSICIONES = [
        'pendiente' => [...self::RESERVAN, ...self::DESCUENTAN, 'cancelado'],
        'en_preparacion' => [...self::RESERVAN, ...self::DESCUENTAN, 'cancelado'],
        'para_despachar' => [...self::RESERVAN, ...self::DESCUENTAN, 'cancelado'],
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
        return in_array($this->getOriginal('estado'), self::DESCUENTAN, true);
    }

    /**
     * Rehace las salidas de stock del pedido según su estado actual. Cada producto sale del lote del vencimiento
     * que se eligió (sin vencimiento, del más viejo). Cuando recién sale del depósito tiene que haber stock,
     * también en el lote elegido: nunca queda en negativo.
     * Si ya había salido (tiene salidas registradas), esos cajones ya estaban descontados y no se vuelven a pedir.
     * Se llama dentro de una transacción.
     */
    public function syncStock(?int $userId = null): void
    {
        $yaHabiaSalido = $this->movimientos()->exists();
        $this->movimientos()->delete();

        if (! in_array($this->estado, self::DESCUENTAN, true)) {
            return;
        }

        $items = $this->items()->get();
        if (! $yaHabiaSalido) {
            $motivo = 'El pedido #'.str_pad((string) $this->id, 4, '0', STR_PAD_LEFT).' no puede salir: falta stock.';
            Stock::exigir(
                $items->groupBy(fn (PedidoItem $i) => $i->producto_id.'-'.$i->deposito_id)->map(fn ($g) => (int) $g->sum('cajones'))->all(),
                'items',
                $motivo,
            );
            Stock::exigirVencimientos(
                $items->filter(fn (PedidoItem $i) => $i->vencimiento !== null)
                    ->groupBy(fn (PedidoItem $i) => $i->producto_id.'-'.$i->deposito_id.'|'.$i->vencimiento?->toDateString())
                    ->map(fn ($g) => (int) $g->sum('cajones'))->all(),
                'items',
                $motivo,
            );
        }

        foreach ($items as $item) {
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
