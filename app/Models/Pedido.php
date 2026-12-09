<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['fecha', 'fecha_entrega', 'cliente_id', 'vendedor_id', 'chofer_id', 'camion', 'estado', 'lugar_entrega', 'observaciones', 'hoja_ruta_id', 'orden_ruta', 'created_by'])]
class Pedido extends Model
{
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

    protected function casts(): array
    {
        return ['fecha' => 'datetime', 'fecha_entrega' => 'date:Y-m-d'];
    }

    public function cliente(): BelongsTo
    {
        return $this->belongsTo(Cliente::class);
    }

    public function vendedor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'vendedor_id');
    }

    public function chofer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'chofer_id');
    }

    public function creador(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function hojaRuta(): BelongsTo
    {
        return $this->belongsTo(HojaRuta::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(PedidoItem::class);
    }

    public function movimientos(): HasMany
    {
        return $this->hasMany(StockMovimiento::class);
    }

    /** Rehace las salidas de stock del pedido según su estado actual. */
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
                'cajones' => -$item->cajones,
                'tipo' => 'pedido',
                'user_id' => $userId,
            ]);
        }
    }
}
