<?php

namespace App\Support;

use App\Enums\Sistema;
use App\Models\Deposito;
use App\Models\Pedido;
use App\Models\PedidoItem;
use App\Models\Producto;
use App\Models\StockMovimiento;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;

/**
 * Stock de producto terminado, en cajones.
 * Las salidas (pedidos despachados, ajustes negativos) consumen primero los lotes más viejos (FIFO),
 * así cada lote que queda conserva su fecha de producción y se sabe cuántos días lleva en depósito.
 */
final class Stock
{
    /**
     * Lotes con saldo distinto de cero.
     *
     * @return Collection<int, array{producto_id: int, deposito_id: int, fecha: string, vence: string|null, cajones: int}>
     */
    public static function lotes(?int $depositoId = null): Collection
    {
        $vence = fn (string $fecha) => Sistema::actual()?->vencimientos()
            ? Carbon::parse($fecha)->addDays(Sistema::DIAS_VENCIMIENTO)->toDateString()
            : null;

        $base = fn () => StockMovimiento::query()
            ->when($depositoId, fn ($q) => $q->where('deposito_id', $depositoId));

        $entradas = $base()->where('cajones', '>', 0)
            ->selectRaw('producto_id, deposito_id, fecha_produccion, SUM(cajones) as total')
            ->groupBy('producto_id', 'deposito_id', 'fecha_produccion')
            ->orderBy('fecha_produccion')
            ->toBase()->get()
            ->groupBy(fn ($r) => $r->producto_id.'-'.$r->deposito_id);

        $salidas = $base()->where('cajones', '<', 0)
            ->selectRaw('producto_id, deposito_id, -SUM(cajones) as total')
            ->groupBy('producto_id', 'deposito_id')
            ->toBase()->get()
            ->keyBy(fn ($r) => $r->producto_id.'-'.$r->deposito_id);

        $lotes = collect();
        $hoy = Carbon::today()->toDateString();

        foreach ($entradas->keys()->merge($salidas->keys())->unique() as $clave) {
            [$productoId, $depositoIdLote] = array_map('intval', explode('-', (string) $clave));
            $resta = (int) ($salidas[$clave]->total ?? 0);

            foreach ($entradas[$clave] ?? [] as $entrada) {
                $saldo = (int) $entrada->total - $resta;
                $resta = max(0, -$saldo);

                if ($saldo > 0) {
                    $fecha = Carbon::parse($entrada->fecha_produccion)->toDateString();
                    $lotes->push([
                        'producto_id' => $productoId,
                        'deposito_id' => $depositoIdLote,
                        'fecha' => $fecha,
                        'vence' => $vence($fecha),
                        'cajones' => $saldo,
                    ]);
                }
            }

            // Se despachó más de lo registrado: queda en negativo hasta que se cargue la producción.
            if ($resta > 0) {
                $lotes->push(['producto_id' => $productoId, 'deposito_id' => $depositoIdLote, 'fecha' => $hoy, 'vence' => null, 'cajones' => -$resta]);
            }
        }

        return $lotes;
    }

    /**
     * Cajones reservados por pedidos que todavía no salieron, por "producto-deposito".
     * Con $antesDe, solo los de pedidos con número menor.
     *
     * @return Collection<string, int>
     */
    public static function reservado(?int $exceptoPedidoId = null, ?int $antesDe = null): Collection
    {
        return PedidoItem::query()
            ->join('pedidos', 'pedidos.id', '=', 'pedido_items.pedido_id')
            ->whereIn('pedidos.estado', Pedido::RESERVAN)
            ->when($exceptoPedidoId, fn ($q) => $q->where('pedidos.id', '!=', $exceptoPedidoId))
            ->when($antesDe, fn ($q) => $q->where('pedidos.id', '<', $antesDe))
            ->selectRaw('pedido_items.producto_id, pedido_items.deposito_id, SUM(pedido_items.cajones) as total')
            ->groupBy('pedido_items.producto_id', 'pedido_items.deposito_id')
            ->toBase()->get()
            ->mapWithKeys(fn ($r) => [$r->producto_id.'-'.$r->deposito_id => (int) $r->total]);
    }

    /**
     * Vencimiento que le toca a cada producto de un pedido: el del lote más viejo que le queda.
     * Los pedidos se atienden por número: los lotes viejos se los llevan primero los anteriores que siguen reservando.
     * Un pedido que está saliendo se lleva lo más viejo que hay en el depósito (así descuenta Stock::lotes).
     *
     * @return Collection<string, string> "producto-deposito" => fecha de vencimiento
     */
    public static function vencimientos(?Pedido $pedido = null): Collection
    {
        if (! Sistema::actual()?->vencimientos()) {
            return collect();
        }

        $antes = $pedido && in_array($pedido->estado, Pedido::DESCUENTAN, true)
            ? collect()
            : self::reservado($pedido?->id, $pedido?->id);

        $vence = [];
        $saltar = $antes->all();

        foreach (self::lotes()->where('cajones', '>', 0)->sortBy('fecha') as $lote) {
            $clave = $lote['producto_id'].'-'.$lote['deposito_id'];

            if (isset($vence[$clave]) || $lote['vence'] === null) {
                continue;
            }

            if (($saltar[$clave] ?? 0) < $lote['cajones']) {
                $vence[$clave] = $lote['vence'];
            } else {
                $saltar[$clave] -= $lote['cajones'];
            }
        }

        return collect($vence);
    }

    /**
     * Cajones en depósito por "producto-deposito".
     *
     * @return Collection<string, int>
     */
    public static function totales(?int $depositoId = null): Collection
    {
        return StockMovimiento::query()
            ->when($depositoId, fn ($q) => $q->where('deposito_id', $depositoId))
            ->selectRaw('producto_id, deposito_id, SUM(cajones) as total')
            ->groupBy('producto_id', 'deposito_id')
            ->toBase()->get()
            ->mapWithKeys(fn ($r) => [$r->producto_id.'-'.$r->deposito_id => (int) $r->total]);
    }

    /**
     * Frena la operación si en algún "producto-deposito" no hay los cajones que se necesitan.
     * Bloquea antes las filas de esos productos: dos salidas a la vez no pueden llevarse el mismo stock.
     * Se llama dentro de una transacción.
     *
     * @param  array<string, int>  $necesario  cajones por "producto-deposito"
     */
    public static function exigir(array $necesario, string $campo, string $motivo): void
    {
        $necesario = array_filter($necesario, fn (int $cajones) => $cajones > 0);

        if (! $necesario) {
            return;
        }

        $codigos = Producto::query()->whereIn('id', array_map(fn ($k) => (int) $k, array_keys($necesario)))
            ->lockForUpdate()->pluck('codigo', 'id');
        $depositos = Deposito::query()->pluck('nombre', 'id');
        $totales = self::totales();
        $faltan = [];
        $unidad = Sistema::actual()?->unidadDeConteo() ?? 'cajones';

        foreach ($necesario as $clave => $cajones) {
            $hay = $totales[$clave] ?? 0;

            if ($hay < $cajones) {
                [$productoId, $depositoId] = explode('-', $clave);
                $faltan[] = "{$codigos[$productoId]} en {$depositos[$depositoId]}: hay {$hay} {$unidad} y se necesitan {$cajones}.";
            }
        }

        if ($faltan) {
            throw ValidationException::withMessages([$campo => $motivo.' '.implode(' ', $faltan)]);
        }
    }
}
