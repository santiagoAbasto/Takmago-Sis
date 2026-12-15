<?php

namespace App\Support;

use App\Enums\Sistema;
use App\Models\InsumoMovimiento;
use App\Models\Pedido;
use App\Models\Producto;
use App\Models\StockMovimiento;
use Illuminate\Support\Facades\DB;

/**
 * Descuento automático de insumos, opcional: solo los insumos con el descuento prendido y solo en los productos a los
 * que se les cargó cuánto llevan por cajón (Avícola) o por paquete (Recyclamen).
 * Recyclamen descuenta al cargar la producción; Avícola, al cargar el pedido (ver Sistema::descuentaInsumosAl).
 * Cada consumo queda atado a su origen y se rehace con él: editar recalcula, cancelar o borrar devuelve.
 * El stock de insumos puede quedar en negativo: no frena la producción ni los pedidos, y el dashboard avisa.
 */
final class ConsumoInsumos
{
    /** Rehace el consumo de un pedido según su estado (cancelado no consume). Dentro de una transacción. */
    public static function dePedido(Pedido $pedido, ?int $userId = null): void
    {
        InsumoMovimiento::query()->where('pedido_id', $pedido->id)->delete();

        if (Sistema::actual()?->descuentaInsumosAl() !== 'pedido' || ! in_array($pedido->estado, Pedido::DESCUENTAN, true)) {
            return;
        }

        foreach ($pedido->items()->get() as $item) {
            self::registrar($item->producto_id, $item->deposito_id, $item->cajones, $userId, ['pedido_id' => $pedido->id]);
        }
    }

    /** Rehace el consumo de un registro de producción. Dentro de una transacción. */
    public static function deProduccion(StockMovimiento $produccion): void
    {
        InsumoMovimiento::query()->where('stock_movimiento_id', $produccion->id)->delete();

        if (Sistema::actual()?->descuentaInsumosAl() !== 'produccion' || $produccion->tipo !== 'produccion') {
            return;
        }

        self::registrar($produccion->producto_id, $produccion->deposito_id, $produccion->cajones, $produccion->user_id, ['stock_movimiento_id' => $produccion->id]);
    }

    /**
     * @param  int  $cantidad  en la unidad de conteo del sistema (cajones en Avícola, unidades en Recyclamen)
     * @param  array<string, int>  $origen
     */
    private static function registrar(int $productoId, int $depositoId, int $cantidad, ?int $userId, array $origen): void
    {
        $producto = Producto::query()->find($productoId);

        if (! $producto) {
            return;
        }

        // La receta va por bulto (cajón o paquete): Recyclamen guarda unidades, que se pasan a paquetes.
        $bultos = ($producto->sistema ?? Sistema::Avicola)->unidades()['cuenta'] === 'unidad'
            ? $cantidad / max(1, (int) $producto->maples_por_cajon)
            : $cantidad;

        $recetas = DB::table('insumo_consumos')
            ->join('insumos', 'insumos.id', '=', 'insumo_consumos.insumo_id')
            ->where('insumo_consumos.producto_id', $productoId)
            ->where('insumos.descuento_automatico', true)
            ->where('insumos.activo', true)
            ->get(['insumo_consumos.insumo_id', 'insumo_consumos.cantidad']);

        foreach ($recetas as $receta) {
            $usado = round((float) $receta->cantidad * $bultos, 2);

            if ($usado > 0) {
                InsumoMovimiento::create([
                    'insumo_id' => $receta->insumo_id, 'deposito_id' => $depositoId, 'cantidad' => -$usado,
                    'tipo' => 'consumo', 'user_id' => $userId, ...$origen,
                ]);
            }
        }
    }
}
