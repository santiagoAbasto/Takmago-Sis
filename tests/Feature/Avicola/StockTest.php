<?php

namespace Tests\Feature\Avicola;

use App\Enums\Sistema;
use App\Models\HojaRuta;
use App\Models\Pedido;
use App\Support\Stock;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class StockTest extends TestCase
{
    use CreaAvicola, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->crearBase();
    }

    public function test_las_salidas_consumen_primero_el_lote_mas_viejo(): void
    {
        $this->producir(10, '2026-12-01');
        $this->producir(20, '2026-12-03');
        $admin = $this->admin();

        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('en_camino', 15, $admin->id))->assertSessionHasNoErrors();

        $this->assertSame(
            [['fecha' => '2026-12-03', 'cajones' => 15]],
            Stock::lotes()->map(fn ($l) => ['fecha' => $l['fecha'], 'cajones' => $l['cajones']])->all(),
        );
    }

    public function test_un_pedido_descuenta_desde_que_se_carga_y_devuelve_al_cancelarse(): void
    {
        $this->producir(100, '2026-12-01');
        $admin = $this->admin();
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('pendiente', 30, $admin->id))->assertSessionHasNoErrors();
        $pedido = Pedido::firstOrFail();
        $clave = $this->producto->id.'-'.$this->deposito->id;

        $this->assertSame(70, Stock::totales()[$clave], 'pendiente ya descuenta');

        $this->actingAs($admin)->put(route('sistema.pedidos.update', $pedido), $this->datosPedido('para_despachar', 30, $admin->id));
        $this->actingAs($admin)->patch(route('sistema.hoja-ruta.estado', $pedido), ['estado' => 'en_camino']);
        $this->assertSame(70, Stock::totales()[$clave], 'salir no vuelve a descontar');

        $this->actingAs($admin)->patch(route('sistema.hoja-ruta.estado', $pedido), ['estado' => 'para_despachar']);
        $this->assertSame(70, Stock::totales()[$clave], 'si vuelve sin entregarse sigue descontado');

        $this->actingAs($admin)->put(route('sistema.pedidos.update', $pedido), $this->datosPedido('cancelado', 30, $admin->id));
        $this->assertSame(100, Stock::totales()[$clave], 'cancelado devuelve el stock');

        $this->actingAs($admin)->put(route('sistema.pedidos.update', $pedido), $this->datosPedido('pendiente', 30, $admin->id))->assertSessionHasNoErrors();
        $this->assertSame(70, Stock::totales()[$clave], 'reactivado vuelve a descontar');
    }

    public function test_cada_lote_vence_cuatro_dias_despues_de_producirse(): void
    {
        $this->producir(10, '2026-12-01');

        $this->assertSame('2026-12-05', Sistema::Avicola->usar(fn () => Stock::lotes()->first()['vence']));
    }

    public function test_el_pedido_toma_el_vencimiento_del_lote_que_le_toca_por_numero(): void
    {
        $this->producir(10, '2026-12-01');
        $this->producir(20, '2026-12-03');
        $admin = $this->admin();
        $vence = fn () => Pedido::with('items')->orderBy('id')->get()->map(fn ($p) => $p->items->first()->vencimiento->toDateString())->all();

        // datosPedido manda un vencimiento a mano (2027-01-15): no se usa, sale del stock.
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('pendiente', 8, $admin->id));
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('pendiente', 2, $admin->id));
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('pendiente', 5, $admin->id));

        // #1 y #2 se reparten el lote del 1/12; a #3 ya le toca el del 3/12.
        $this->assertSame(['2026-12-05', '2026-12-05', '2026-12-07'], $vence());

        // Al salir, #3 sigue con el lote que le tocó: los anteriores ya se llevaron el del 1/12.
        $tercero = Pedido::orderByDesc('id')->firstOrFail();
        $this->actingAs($admin)->put(route('sistema.pedidos.update', $tercero), $this->datosPedido('en_camino', 5, $admin->id))->assertSessionHasNoErrors();
        $this->assertSame('2026-12-07', $vence()[2]);
    }

    public function test_borrar_un_pedido_o_sacarle_cajones_devuelve_el_stock(): void
    {
        $this->producir(100, '2026-12-01');
        $admin = $this->admin();
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('pendiente', 30, $admin->id));
        $pedido = Pedido::firstOrFail();
        $clave = $this->producto->id.'-'.$this->deposito->id;

        $this->assertSame(70, Stock::totales()[$clave]);

        $this->actingAs($admin)->put(route('sistema.pedidos.update', $pedido), $this->datosPedido('pendiente', 10, $admin->id));
        $this->assertSame(90, Stock::totales()[$clave]);

        $this->actingAs($admin)->delete(route('sistema.pedidos.destroy', $pedido));
        $this->assertSame(100, Stock::totales()[$clave]);
    }

    public function test_editar_stock_registra_la_diferencia_como_ajuste(): void
    {
        $this->producir(50, '2026-12-01');
        $this->actingAs($this->admin())->put(route('sistema.stock.ajustar'), [
            'producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id, 'cajones' => 44,
        ])->assertSessionHasNoErrors();

        $this->assertDatabaseHas('stock_movimientos', ['tipo' => 'ajuste', 'cajones' => -6]);
        $this->assertSame(44, Stock::totales()->first());
    }

    public function test_despachar_la_hoja_de_ruta_no_vuelve_a_descontar(): void
    {
        $this->producir(100, '2026-12-01');
        $admin = $this->admin();
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('para_despachar', 40, $admin->id));
        $this->assertSame(60, Stock::totales()->first());

        $this->actingAs($admin)->post(route('sistema.hoja-ruta.store'), [
            'pedidos' => [Pedido::firstOrFail()->id], 'deposito_id' => $this->deposito->id, 'fecha' => '2026-12-10',
        ])->assertRedirect();
        $hoja = HojaRuta::firstOrFail();
        $this->actingAs($admin)->post(route('sistema.hoja-ruta.despachar', $hoja));

        $this->assertSame('en_camino', Pedido::firstOrFail()->estado);
        $this->assertSame(60, Stock::totales()->first());
    }
}
