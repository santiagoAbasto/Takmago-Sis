<?php

namespace App\Console\Commands;

use App\Enums\Sistema;
use App\Models\Deposito;
use App\Models\Insumo;
use App\Models\InsumoMovimiento;
use App\Models\Pedido;
use App\Models\PedidoItem;
use App\Models\Producto;
use App\Models\StockMovimiento;
use App\Models\User;
use App\Support\Stock;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Solo para la demo: con los días el stock de prueba queda vencido o se acaba. Esto lo deja como recién cargado:
 * pone en cero lo que hay (los lotes viejos desaparecen), carga producción de ayer y de hoy, hace descontar a los
 * pedidos abiertos que todavía no habían descontado y repone los insumos que quedaron por debajo del mínimo.
 * No borra nada: todo queda registrado como ajustes, producción e ingresos.
 */
#[Signature('takmago:renovar-stock-demo {--force : No pedir confirmación}')]
#[Description('Demo: deja el stock de producto terminado e insumos como recién cargado')]
class RenovarStockDemo extends Command
{
    public function handle(): int
    {
        if (! $this->option('force') && ! $this->confirm('Esto reemplaza el stock actual por stock de prueba. ¿Es una demo?')) {
            return self::FAILURE;
        }

        $usuario = User::administradores()->value('id');

        foreach (Sistema::cases() as $sistema) {
            $sistema->usar(fn () => DB::transaction(fn () => $this->renovar($sistema, $usuario)));
        }

        return self::SUCCESS;
    }

    private function renovar(Sistema $sistema, ?int $usuario): void
    {
        $hoy = Carbon::today();
        $ajuste = fn (int $productoId, int $depositoId, int $cajones, Carbon $fecha) => StockMovimiento::create([
            'producto_id' => $productoId, 'deposito_id' => $depositoId, 'fecha_produccion' => $fecha,
            'cajones' => $cajones, 'tipo' => 'ajuste', 'motivo' => 'Renovación del stock de prueba', 'user_id' => $usuario,
        ]);

        // 1. Lo que hay queda en cero. Un faltante se compensa con una entrada vieja, que se consume primero.
        foreach (Stock::totales() as $clave => $total) {
            [$productoId, $depositoId] = array_map('intval', explode('-', (string) $clave));
            if ($total !== 0) {
                $ajuste($productoId, $depositoId, -$total, $total > 0 ? $hoy : $hoy->copy()->subDays(30));
            }
        }

        // 2. Lo que necesitan los pedidos abiertos que se cargaron antes de que los pedidos descontaran al cargarse.
        $pendientes = Pedido::query()->whereIn('estado', Pedido::DESCUENTAN)->whereDoesntHave('movimientos')->orderBy('id')->get();
        $necesario = PedidoItem::query()->whereIn('pedido_id', $pendientes->modelKeys())->get()
            ->groupBy(fn (PedidoItem $i) => $i->producto_id.'-'.$i->deposito_id)
            ->map(fn ($items) => (int) $items->sum('cajones'));

        // 3. Producción de ayer y de hoy en los depósitos que producen (los que ya tenían producción).
        $depositos = Deposito::query()->where('activo', true)
            ->whereIn('id', StockMovimiento::query()->where('tipo', 'produccion')->select('deposito_id'))->pluck('id');
        if ($depositos->isEmpty()) {
            $depositos = Deposito::query()->where('activo', true)->pluck('id');
        }
        $depositos = $depositos->merge($necesario->keys()->map(fn ($k) => (int) explode('-', (string) $k)[1]))->unique();

        $producir = fn (int $productoId, int $depositoId, int $cantidad, Carbon $dia) => StockMovimiento::create([
            'producto_id' => $productoId, 'deposito_id' => $depositoId, 'fecha_produccion' => $dia,
            'cajones' => $cantidad, 'tipo' => 'produccion', 'turno' => 'manana', 'user_id' => $usuario,
            'created_at' => $dia->copy()->setTime(9, 0),
        ]);
        $lotes = 0;
        foreach (Producto::query()->where('activo', true)->get() as $producto) {
            foreach ($depositos as $depositoId) {
                foreach ([$hoy->copy()->subDay(), $hoy] as $i => $dia) {
                    $cantidad = $producto->cantidad(0, $sistema->unidades()['cuenta'] === 'bulto'
                        ? (int) ($producto->cajones_por_pallet ?: 12) * mt_rand(2, 4)
                        : mt_rand(15, 30));
                    // El lote de ayer, que se consume primero, también cubre a los pedidos abiertos.
                    if ($i === 0) {
                        $cantidad += $necesario->pull($producto->id.'-'.$depositoId, 0);
                    }
                    $producir($producto->id, $depositoId, $cantidad, $dia);
                    $lotes++;
                }
            }
        }

        // Lo que piden los pedidos abiertos de productos o depósitos dados de baja.
        foreach ($necesario as $clave => $cantidad) {
            [$productoId, $depositoId] = array_map('intval', explode('-', (string) $clave));
            $producir($productoId, $depositoId, $cantidad, $hoy->copy()->subDay());
            $lotes++;
        }

        // 4. Los pedidos que siguen en el depósito (y los que todavía no habían descontado) toman el vencimiento
        //    del lote de ayer, porque los lotes viejos ya no están, y descuentan con la regla nueva.
        $vence = $sistema->vencimientos() ? $hoy->copy()->subDay()->addDays(Sistema::DIAS_VENCIMIENTO)->toDateString() : null;
        foreach (Pedido::query()->whereIn('estado', Pedido::EN_DEPOSITO)->get()->merge($pendientes)->unique('id') as $pedido) {
            $pedido->items()->update(['vencimiento' => $vence]);
            $pedido->syncStock($usuario);
        }

        // 5. Insumos: los que están por debajo de tres veces su mínimo (o de 50) se reponen hasta ahí.
        $repuestos = 0;
        foreach (Insumo::query()->where('activo', true)->get() as $insumo) {
            $objetivo = max(($insumo->stock_minimo ?? 0) * 3, 50);
            $saldo = (float) InsumoMovimiento::query()->where('insumo_id', $insumo->id)->sum('cantidad');
            if ($saldo < $objetivo) {
                $depositoId = InsumoMovimiento::query()->where('insumo_id', $insumo->id)
                    ->groupBy('deposito_id')->orderByRaw('COUNT(*) DESC')->value('deposito_id') ?? $depositos->first();
                InsumoMovimiento::create([
                    'insumo_id' => $insumo->id, 'deposito_id' => $depositoId, 'cantidad' => round($objetivo - $saldo, 2),
                    'tipo' => 'ingreso', 'user_id' => $usuario,
                ]);
                $repuestos++;
            }
        }

        $this->info("{$sistema->value}: {$lotes} lotes nuevos, {$pendientes->count()} pedidos abiertos descontados, {$repuestos} insumos repuestos.");
    }
}
