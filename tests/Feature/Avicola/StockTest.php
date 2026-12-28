<?php

namespace Tests\Feature\Avicola;

use App\Enums\Sistema;
use App\Models\HojaRuta;
use App\Models\Insumo;
use App\Models\InsumoMovimiento;
use App\Models\Pedido;
use App\Models\StockMovimiento;
use App\Support\Stock;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class StockTest extends TestCase
{
    use CreaAvicola, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->crearBase();
    }

    public function test_el_pedido_sale_del_lote_del_vencimiento_elegido(): void
    {
        $this->producir(10, '2026-12-01');
        $this->producir(20, '2026-12-03');
        $admin = $this->admin();

        // Elige el lote del 3/12 (vence el 7/12) aunque haya uno más viejo.
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('en_camino', 15, $admin->id, '2026-12-07'))->assertSessionHasNoErrors();

        $this->assertSame('2026-12-07', Pedido::firstOrFail()->items()->firstOrFail()->vencimiento?->toDateString());
        $this->assertSame(
            [['fecha' => '2026-12-01', 'cajones' => 10], ['fecha' => '2026-12-03', 'cajones' => 5]],
            Stock::lotes()->map(fn ($l) => ['fecha' => $l['fecha'], 'cajones' => $l['cajones']])->values()->all(),
        );
    }

    public function test_las_salidas_sin_lote_consumen_primero_el_mas_viejo(): void
    {
        $this->producir(10, '2026-12-01');
        $this->producir(20, '2026-12-03');
        StockMovimiento::create([
            'producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id,
            'fecha_produccion' => '2026-12-04', 'cajones' => -15, 'tipo' => 'ajuste',
        ]);

        $this->assertSame(
            [['fecha' => '2026-12-03', 'cajones' => 15]],
            Stock::lotes()->map(fn ($l) => ['fecha' => $l['fecha'], 'cajones' => $l['cajones']])->values()->all(),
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

        $this->actingAs($admin)->put(route('sistema.pedidos.update', $pedido), [...$this->datosPedido('cancelado', 30, $admin->id), 'motivo' => 'Prueba']);
        $this->assertSame(100, Stock::totales()[$clave], 'cancelado devuelve el stock');

        $this->actingAs($admin)->put(route('sistema.pedidos.update', $pedido), $this->datosPedido('pendiente', 30, $admin->id))->assertSessionHasNoErrors();
        $this->assertSame(70, Stock::totales()[$clave], 'reactivado vuelve a descontar');
    }

    public function test_cada_lote_vence_cuatro_dias_despues_de_producirse(): void
    {
        $this->producir(10, '2026-12-01');

        $this->assertSame('2026-12-05', Sistema::Avicola->usar(fn () => Stock::lotes()->first()['vence']));
    }

    public function test_el_formulario_ofrece_los_vencimientos_en_stock_con_lo_libre(): void
    {
        $this->producir(10, '2026-12-01');
        $this->producir(20, '2026-12-03');
        $admin = $this->admin();
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('pendiente', 4, $admin->id, '2026-12-05'));

        // Del lote que vence el 5/12 quedan libres 6: el otro pedido eligió 4.
        $this->actingAs($admin)->get(route('sistema.pedidos.create'))->assertInertia(fn (Assert $page) => $page->where(
            'vencimientos.'.$this->producto->id.'-'.$this->deposito->id,
            [['vence' => '2026-12-05', 'disponibles' => 6], ['vence' => '2026-12-07', 'disponibles' => 20]],
        )->etc());
    }

    public function test_el_vencimiento_es_obligatorio_y_tiene_que_estar_en_stock(): void
    {
        $admin = $this->admin();

        // Sin stock no hay qué elegir: el pedido se guarda sin vencimiento.
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('pendiente', 5, $admin->id))->assertSessionHasNoErrors();
        $this->assertNull(Pedido::firstOrFail()->items()->firstOrFail()->vencimiento);

        $this->producir(10, '2026-12-01');
        $sinElegir = $this->datosPedido('pendiente', 5, $admin->id);
        $sinElegir['items'][0]['vencimiento'] = null;
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $sinElegir)->assertSessionHasErrors('items.0.vencimiento');
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('pendiente', 5, $admin->id, '2027-01-15'))->assertSessionHasErrors('items.0.vencimiento');
        $this->assertSame(1, Pedido::count());
    }

    public function test_si_el_lote_elegido_no_alcanza_se_carga_igual_y_el_resto_sale_del_mas_viejo(): void
    {
        $this->producir(10, '2026-12-01');
        $this->producir(20, '2026-12-03');
        $admin = $this->admin();

        // En el depósito hay 30, pero el lote que vence el 5/12 tiene 10: los 5 que faltan salen del siguiente.
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('en_camino', 15, $admin->id, '2026-12-05'))->assertSessionHasNoErrors();
        $this->assertSame(1, Pedido::count());
        $this->assertSame(['2026-12-03' => 15], Sistema::Avicola->usar(fn () => Stock::lotes()->mapWithKeys(fn ($l) => [$l['fecha'] => $l['cajones']])->all()));
        $this->assertSame([], Stock::faltantes());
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

        $this->actingAs($admin)->delete(route('sistema.pedidos.destroy', $pedido), ['motivo' => 'Prueba']);
        $this->assertSame(100, Stock::totales()[$clave]);
    }

    public function test_editar_stock_registra_la_diferencia_como_ajuste(): void
    {
        $this->producir(50, '2026-12-01');
        $this->actingAs($this->admin())->put(route('sistema.stock.ajustar'), [
            'producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id, 'cajones' => 44, 'motivo' => 'Se rompieron 6',
        ])->assertSessionHasNoErrors();

        $this->assertDatabaseHas('stock_movimientos', ['tipo' => 'ajuste', 'cajones' => -6]);
        $this->assertSame(44, Stock::totales()->first());
    }

    public function test_editar_stock_corrige_cada_lote_por_su_fecha(): void
    {
        $this->producir(10, '2026-12-01');
        $this->producir(20, '2026-12-03');
        $lotes = fn () => Sistema::Avicola->usar(fn () => Stock::lotes()->mapWithKeys(fn ($l) => [$l['fecha'] => $l['cajones']])->all());

        // Baja el lote del 3/12 y sube el del 1/12: cada diferencia queda en su lote, no en el más viejo.
        $this->actingAs($this->admin())->put(route('sistema.stock.ajustar'), [
            'producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id,
            'lotes' => [['fecha' => '2026-12-03', 'cajones' => 12], ['fecha' => '2026-12-01', 'cajones' => 15]], 'motivo' => 'Recuento',
        ])->assertSessionHasNoErrors();
        $this->assertSame(['2026-12-01' => 15, '2026-12-03' => 12], $lotes());

        // Un lote que ya no está en stock no se puede tocar.
        $this->actingAs($this->admin())->put(route('sistema.stock.ajustar'), [
            'producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id,
            'lotes' => [['fecha' => '2026-12-02', 'cajones' => 5]], 'motivo' => 'Recuento',
        ])->assertSessionHasErrors('lotes.0.cajones');
        $this->assertSame(['2026-12-01' => 15, '2026-12-03' => 12], $lotes());
    }

    public function test_sin_stock_editar_crea_un_lote_de_hoy(): void
    {
        $this->actingAs($this->admin())->put(route('sistema.stock.ajustar'), [
            'producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id,
            'lotes' => [['fecha' => null, 'cajones' => 8]], 'motivo' => 'Recuento',
        ])->assertSessionHasNoErrors();

        $this->assertSame([now()->toDateString() => 8], Stock::lotes()->mapWithKeys(fn ($l) => [$l['fecha'] => $l['cajones']])->all());
    }

    public function test_los_insumos_se_descuentan_al_ingresar_la_produccion_y_no_con_el_pedido(): void
    {
        $admin = $this->admin();
        // B1: 24 cajones por pallet; un estuche por cajón.
        $estuches = Insumo::create(['codigo' => 'EST', 'nombre' => 'Estuches', 'categoria' => 'Cajas y estuches', 'unidad' => 'unidades', 'descuento_automatico' => true]);
        $estuches->productos()->attach($this->producto->id, ['por_pallet' => 24]);
        $saldo = fn () => (float) InsumoMovimiento::query()->where('insumo_id', $estuches->id)->sum('cantidad');
        // Con consumo cargado pero el descuento automático apagado, no se toca.
        $cinta = Insumo::create(['codigo' => 'CIN', 'nombre' => 'Cinta', 'categoria' => 'Embalaje', 'unidad' => 'unidades']);
        $cinta->productos()->attach($this->producto->id, ['por_pallet' => 2]);

        $this->actingAs($admin)->post(route('sistema.produccion.store'), [
            'producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id, 'turno' => 'manana', 'pallets' => 1, 'cajones' => 6,
        ])->assertSessionHasNoErrors();
        $this->assertSame(-30.0, $saldo());
        $this->assertFalse(InsumoMovimiento::query()->where('insumo_id', $cinta->id)->exists());

        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('en_camino', 12, $admin->id))->assertSessionHasNoErrors();
        $this->assertSame(-30.0, $saldo());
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

    public function test_cancelar_la_hoja_de_ruta_devuelve_los_pedidos_a_listo_para_entregar(): void
    {
        $this->producir(100, '2026-12-01');
        $admin = $this->admin();
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('para_despachar', 40, $admin->id));
        $this->actingAs($admin)->post(route('sistema.hoja-ruta.store'), [
            'pedidos' => [Pedido::firstOrFail()->id], 'deposito_id' => $this->deposito->id, 'fecha' => '2026-12-10',
        ]);
        $hoja = HojaRuta::firstOrFail();
        $this->actingAs($admin)->post(route('sistema.hoja-ruta.despachar', $hoja));
        $this->assertSame(60, Stock::totales()->first());

        $this->actingAs($admin)->post(route('sistema.hoja-ruta.cancelar', $hoja))->assertRedirect(route('sistema.hoja-ruta.index'));

        $pedido = Pedido::firstOrFail();
        $this->assertSame(['para_despachar', null], [$pedido->estado, $pedido->hoja_ruta_id]);
        $this->assertSame('cancelada', $hoja->refresh()->estado);
        $this->assertSame(60, Stock::totales()->first(), 'siguen cargados, así que siguen descontados');
    }
}
