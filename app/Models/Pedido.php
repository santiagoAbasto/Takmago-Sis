<?php

namespace App\Models;

use App\Models\Concerns\DelSistema;
use App\Support\ConsumoInsumos;
use App\Support\Stock;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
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
    use DelSistema;

    public const ESTADOS = [
        'pendiente' => 'Pendiente',
        'en_preparacion' => 'En preparación',
        'para_despachar' => 'Listo para entregar',
        'en_camino' => 'En camino',
        'entregado' => 'Finalizado',
        'cancelado' => 'Cancelado',
    ];

    /** Todavía están en el depósito: sus productos se pueden cambiar y el pedido se puede borrar. */
    public const EN_DEPOSITO = ['pendiente', 'en_preparacion', 'para_despachar'];

    /** Ya salieron del depósito: sus productos quedan fijos y el pedido no se borra. */
    public const SALIERON = ['en_camino', 'entregado'];

    /** Descuentan stock desde que se cargan: todos menos los cancelados. */
    public const DESCUENTAN = [...self::EN_DEPOSITO, ...self::SALIERON];

    /**
     * A qué estados se puede pasar desde cada uno (incluido quedarse igual).
     * Lo que salió del depósito no se cancela: si vuelve sin entregarse pasa a "listo" y desde ahí se cancela (el stock regresa).
     * Un pedido entregado solo puede volver a "en camino", para corregir un error de carga.
     */
    public const TRANSICIONES = [
        'pendiente' => [...self::EN_DEPOSITO, ...self::SALIERON, 'cancelado'],
        'en_preparacion' => [...self::EN_DEPOSITO, ...self::SALIERON, 'cancelado'],
        'para_despachar' => [...self::EN_DEPOSITO, ...self::SALIERON, 'cancelado'],
        'en_camino' => ['para_despachar', 'en_camino', 'entregado'],
        'entregado' => ['en_camino', 'entregado'],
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
     * Rehace la salida de stock del pedido según su estado y le pone a cada producto su vencimiento.
     * El pedido descuenta desde que se carga (todos los estados menos cancelado) y tiene que haber stock para lo que
     * suma: nunca queda en negativo. Lo que ya tenía descontado no se vuelve a pedir, así un cambio de estado no se
     * traba por un ajuste de stock posterior.
     * Se llama dentro de una transacción, después de guardar el pedido.
     */
    public function syncStock(?int $userId = null): void
    {
        $clave = fn (StockMovimiento|PedidoItem $m) => $m->producto_id.'-'.$m->deposito_id;
        $antes = $this->movimientos()->get()->groupBy($clave)->map(fn ($g) => -(int) $g->sum('cajones'));
        $this->movimientos()->delete();
        // Los insumos con descuento automático (Avícola los descuenta con el pedido).
        ConsumoInsumos::dePedido($this, $userId);

        // El vencimiento sale del lote que le toca (ver Stock::vencimientos). Lo que ya salió conserva el suyo.
        $estadoAnterior = $this->getPrevious()['estado'] ?? $this->estado;
        if (! (in_array($estadoAnterior, self::SALIERON, true) && in_array($this->estado, self::SALIERON, true))) {
            $vence = Stock::vencimientos($this);
            foreach ($this->items()->get() as $item) {
                $item->update(['vencimiento' => $vence[$clave($item)] ?? null]);
            }
        }

        if (! in_array($this->estado, self::DESCUENTAN, true)) {
            return;
        }

        $items = $this->items()->get();
        $ahora = $items->groupBy($clave)->map(fn ($g) => (int) $g->sum('cajones'));
        Stock::exigir(
            $ahora->filter(fn (int $cajones, string $k) => $cajones > ($antes[$k] ?? 0))->all(),
            'items',
            'Falta stock para el pedido #'.str_pad((string) $this->id, 4, '0', STR_PAD_LEFT).'.',
        );

        foreach ($items as $item) {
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
