<?php

namespace App\Support;

use App\Enums\Sistema;
use App\Models\Deposito;
use App\Models\Pedido;
use App\Models\Producto;
use App\Models\StockMovimiento;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;

/**
 * Stock de producto terminado, en cajones.
 * Las salidas (pedidos cargados, ajustes negativos) consumen primero los lotes más viejos (FIFO),
 * así cada lote que queda conserva su fecha de producción y se sabe cuántos días lleva en depósito.
 * Con $exceptoPedido se calcula como si ese pedido no hubiera descontado: lo que tiene disponible al editarlo.
 */
final class Stock
{
    /**
     * Lotes con saldo distinto de cero.
     *
     * @return Collection<int, array{producto_id: int, deposito_id: int, fecha: string, vence: string|null, cajones: int}>
     */
    public static function lotes(?int $depositoId = null, ?int $exceptoPedido = null): Collection
    {
        $vence = fn (string $fecha) => Sistema::actual()?->vencimientos()
            ? Carbon::parse($fecha)->addDays(Sistema::DIAS_VENCIMIENTO)->toDateString()
            : null;

        $base = fn () => self::movimientos($depositoId, $exceptoPedido);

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
     * Vencimiento que le toca a cada producto de un pedido: el del lote más viejo que queda sin contar ese pedido.
     * Como los pedidos descuentan al cargarse, los anteriores ya se llevaron los lotes más viejos.
     *
     * @return Collection<string, string> "producto-deposito" => fecha de vencimiento
     */
    public static function vencimientos(?Pedido $pedido = null): Collection
    {
        if (! Sistema::actual()?->vencimientos()) {
            return collect();
        }

        return self::lotes(exceptoPedido: $pedido?->id)
            ->filter(fn (array $l) => $l['cajones'] > 0 && $l['vence'] !== null)
            ->sortBy('fecha')
            ->groupBy(fn (array $l) => $l['producto_id'].'-'.$l['deposito_id'])
            ->map(fn (Collection $lotes) => $lotes->first()['vence']);
    }

    /**
     * Cajones en depósito por "producto-deposito" (sin contar lo que descontó $exceptoPedido).
     *
     * @return Collection<string, int>
     */
    public static function totales(?int $depositoId = null, ?int $exceptoPedido = null): Collection
    {
        return self::movimientos($depositoId, $exceptoPedido)
            ->selectRaw('producto_id, deposito_id, SUM(cajones) as total')
            ->groupBy('producto_id', 'deposito_id')
            ->toBase()->get()
            ->mapWithKeys(fn ($r) => [$r->producto_id.'-'.$r->deposito_id => (int) $r->total]);
    }

    /**
     * Pedidos cargados sin stock suficiente: cuánto le falta a cada uno, por "producto-deposito".
     * Los pedidos descuentan al cargarse aunque no alcance; el saldo negativo de cada producto se le adjudica
     * a los pedidos más nuevos que siguen en el depósito, porque los anteriores ya se llevaron lo que había.
     *
     * @return array<int, array<string, int>> pedido_id => ["producto-deposito" => cajones que faltan]
     */
    public static function faltantes(): array
    {
        $deficit = self::totales()->filter(fn (int $total) => $total < 0)->map(fn (int $total) => -$total)->all();

        if (! $deficit) {
            return [];
        }

        $faltan = [];
        $salidas = StockMovimiento::query()->where('tipo', 'pedido')->where('cajones', '<', 0)
            ->whereHas('pedido', fn ($q) => $q->whereIn('estado', Pedido::EN_DEPOSITO))
            ->orderByDesc('pedido_id')
            ->get(['pedido_id', 'producto_id', 'deposito_id', 'cajones']);

        foreach ($salidas as $salida) {
            $clave = $salida->producto_id.'-'.$salida->deposito_id;
            $toma = min($deficit[$clave] ?? 0, -$salida->cajones);

            if ($toma > 0) {
                $deficit[$clave] -= $toma;
                $faltan[(int) $salida->pedido_id][$clave] = ($faltan[(int) $salida->pedido_id][$clave] ?? 0) + $toma;
            }
        }

        return $faltan;
    }

    /**
     * "faltan 20 cajones de B1 en Cyclamen; faltan 5 de C2 en La Taba".
     *
     * @param  array<string, int>  $faltan  "producto-deposito" => cajones
     */
    public static function textoFaltantes(array $faltan): string
    {
        $codigos = Producto::query()->whereIn('id', array_map(fn ($k) => (int) $k, array_keys($faltan)))->pluck('codigo', 'id');
        $depositos = Deposito::query()->pluck('nombre', 'id');
        $unidad = Sistema::actual()?->unidadDeConteo() ?? 'cajones';
        $partes = [];

        foreach ($faltan as $clave => $cajones) {
            [$productoId, $depositoId] = array_map('intval', explode('-', $clave));
            $partes[] = 'faltan '.number_format($cajones, 0, ',', '.')." {$unidad} de {$codigos[$productoId]}"
                .(Sistema::actual()?->multiDeposito() === false ? '' : " en {$depositos[$depositoId]}");
        }

        return implode('; ', $partes);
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

    /** @return Builder<StockMovimiento> */
    private static function movimientos(?int $depositoId, ?int $exceptoPedido): Builder
    {
        return StockMovimiento::query()
            ->when($depositoId, fn ($q) => $q->where('deposito_id', $depositoId))
            ->when($exceptoPedido, fn ($q) => $q->where(fn ($w) => $w->whereNull('pedido_id')->orWhere('pedido_id', '!=', $exceptoPedido)));
    }
}
