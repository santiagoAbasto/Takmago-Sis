<?php

namespace Tests\Feature\Avicola;

use App\Enums\Sistema;
use App\Models\Pedido;
use App\Support\Stock;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

/** Comando de la demo que deja el stock como recién cargado. */
class RenovarStockDemoTest extends TestCase
{
    use CreaAvicola, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->crearBase();
    }

    public function test_deja_solo_lotes_nuevos_y_hace_descontar_a_los_pedidos_abiertos_viejos(): void
    {
        Carbon::setTestNow('2026-12-15 10:00');
        $this->producir(40, '2026-11-20');
        $admin = $this->admin();
        // Pedido abierto cargado con la regla anterior: no había descontado y pide más de lo que hay.
        $datos = $this->datosPedido('pendiente', 60, $admin->id);
        $viejo = Pedido::create([...collect($datos)->except('items')->all(), 'created_by' => $admin->id]);
        $viejo->items()->createMany(collect($datos['items'])->map(fn ($i) => collect($i)->except('vencimiento')->all())->all());

        $this->artisan('takmago:renovar-stock-demo', ['--force' => true])->assertSuccessful();

        Sistema::Avicola->usar(function () use ($viejo) {
            $lotes = Stock::lotes();
            $this->assertSame(['2026-12-14', '2026-12-15'], $lotes->pluck('fecha')->unique()->sort()->values()->all(), 'los lotes viejos desaparecen');
            $this->assertTrue($lotes->every(fn ($l) => $l['cajones'] > 0), 'nada queda en negativo');
            $this->assertSame(-60, (int) $viejo->movimientos()->sum('cajones'), 'el pedido viejo ya descontó');
            $this->assertSame('2026-12-18', $viejo->items()->first()->vencimiento->toDateString());
        });
    }
}
