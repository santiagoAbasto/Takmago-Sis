<?php

namespace Tests\Feature\Avicola;

use App\Models\HojaRuta;
use App\Models\Pedido;
use App\Models\StockMovimiento;
use App\Support\Stock;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Reglas del pedido de punta a punta: stock, estados, qué se puede cambiar y borrar. */
class PedidoFlujoTest extends TestCase
{
    use CreaAvicola, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->crearBase();
    }

    public function test_un_pedido_no_sale_si_no_hay_stock(): void
    {
        $this->producir(10, '2026-12-01');
        $admin = $this->admin();

        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('en_camino', 30, $admin->id))
            ->assertSessionHasErrors('items');

        $this->assertSame(0, Pedido::count(), 'no queda un pedido a medias');
        $this->assertSame(10, Stock::totales()->first());
    }

    public function test_un_pedido_pendiente_puede_reservar_mas_de_lo_que_hay(): void
    {
        $this->producir(10, '2026-12-01');
        $admin = $this->admin();

        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('pendiente', 30, $admin->id))
            ->assertSessionHasNoErrors();

        $this->assertSame(30, Stock::reservado()->first());
    }

    public function test_si_a_un_pedido_le_falta_stock_la_hoja_no_se_despacha(): void
    {
        $this->producir(50, '2026-12-01');
        $admin = $this->admin();
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('para_despachar', 30, $admin->id));
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('para_despachar', 30, $admin->id));
        $this->actingAs($admin)->post(route('sistema.hoja-ruta.store'), [
            'pedidos' => Pedido::pluck('id')->all(), 'deposito_id' => $this->deposito->id, 'fecha' => '2026-12-10',
        ]);

        $this->actingAs($admin)->post(route('sistema.hoja-ruta.despachar', HojaRuta::firstOrFail()))->assertRedirect();

        $this->assertSame(['para_despachar'], Pedido::pluck('estado')->unique()->values()->all(), 'sale todo o nada');
        $this->assertSame('armada', HojaRuta::firstOrFail()->estado);
        $this->assertSame(50, Stock::totales()->first());
    }

    public function test_lo_que_salio_no_se_borra_ni_cambia_de_productos(): void
    {
        $this->producir(100, '2026-12-01');
        $admin = $this->admin();
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('en_camino', 30, $admin->id));
        $pedido = Pedido::firstOrFail();

        $this->actingAs($admin)->delete(route('sistema.pedidos.destroy', $pedido))->assertRedirect();
        $this->assertModelExists($pedido);

        $this->actingAs($admin)->put(route('sistema.pedidos.update', $pedido), $this->datosPedido('entregado', 50, $admin->id))
            ->assertSessionHasNoErrors();
        $this->assertSame('entregado', $pedido->refresh()->estado);
        $this->assertSame(30, $pedido->items()->sum('cajones'), 'los productos no cambian');
        $this->assertSame(70, Stock::totales()->first());
    }

    public function test_un_pedido_que_ya_salio_no_vuelve_a_exigir_stock(): void
    {
        $this->producir(30, '2026-12-01');
        $admin = $this->admin();
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('en_camino', 30, $admin->id));
        // Saldo negativo heredado de antes de la regla: no tiene que trabar la entrega de lo que ya salió.
        StockMovimiento::create(['producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id,
            'fecha_produccion' => '2026-12-01', 'cajones' => -10, 'tipo' => 'ajuste']);

        $this->actingAs($admin)->patch(route('sistema.hoja-ruta.estado', Pedido::firstOrFail()), ['estado' => 'entregado']);

        $this->assertSame('entregado', Pedido::firstOrFail()->estado);
        $this->assertSame(-10, Stock::totales()->first());
    }

    public function test_borrar_un_pedido_pide_motivo_devuelve_el_stock_y_queda_en_eliminados(): void
    {
        $this->producir(100, '2026-12-01');
        $admin = $this->admin();
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('entregado', 30, $admin->id));
        $pedido = Pedido::firstOrFail();
        $this->assertSame(70, Stock::totales()->first());

        $this->actingAs($admin)->delete(route('sistema.pedidos.destroy', $pedido))->assertSessionHasErrors('motivo');
        $this->actingAs($admin)->delete(route('sistema.pedidos.destroy', $pedido), ['motivo' => 'Se cargó dos veces'])
            ->assertRedirect(route('sistema.pedidos.index'));

        $this->assertSame(0, Pedido::count());
        $this->assertSame(100, Stock::totales()->first(), 'aunque ya había salido, el stock vuelve');
        $borrado = Pedido::onlyTrashed()->firstOrFail();
        $this->assertSame('cancelado', $borrado->estado);
        $this->assertSame(['eliminado', 'Se cargó dos veces', $admin->id], [$borrado->historial()->value('accion'), $borrado->historial()->value('motivo'), $borrado->historial()->value('user_id')]);
        $this->actingAs($admin)->get(route('sistema.pedidos.index', ['eliminados' => 1, 'dias' => 'todos']))
            ->assertInertia(fn ($page) => $page->where('pedidos.data.0.id', $pedido->id)->where('pedidos.data.0.historial.0.motivo', 'Se cargó dos veces')->etc());
    }

    public function test_cancelar_pide_motivo_y_devuelve_el_stock_aunque_ya_haya_salido(): void
    {
        $this->producir(100, '2026-12-01');
        $admin = $this->admin();
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('entregado', 30, $admin->id));
        $pedido = Pedido::firstOrFail();

        $this->actingAs($admin)->put(route('sistema.pedidos.update', $pedido), $this->datosPedido('cancelado', 30, $admin->id))
            ->assertSessionHasErrors('motivo');
        $this->actingAs($admin)->put(route('sistema.pedidos.update', $pedido), [...$this->datosPedido('cancelado', 30, $admin->id), 'motivo' => 'El cliente lo devolvió'])
            ->assertSessionHasNoErrors();

        $this->assertSame('cancelado', $pedido->refresh()->estado);
        $this->assertSame(100, Stock::totales()->first());
        $this->assertSame('El cliente lo devolvió', $pedido->historial()->value('motivo'));
        $this->assertSame($admin->id, $pedido->historial()->value('user_id'));
    }

    public function test_los_estados_siguen_los_pasos_permitidos(): void
    {
        $this->producir(100, '2026-12-01');
        $admin = $this->admin();
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('entregado', 30, $admin->id));
        $pedido = Pedido::firstOrFail();

        $this->actingAs($admin)->put(route('sistema.pedidos.update', $pedido), $this->datosPedido('pendiente', 30, $admin->id))
            ->assertSessionHasErrors('estado');
        $this->actingAs($admin)->patch(route('sistema.hoja-ruta.estado', $pedido), ['estado' => 'para_despachar']);
        $this->assertSame('entregado', $pedido->refresh()->estado);

        $this->actingAs($admin)->patch(route('sistema.hoja-ruta.estado', $pedido), ['estado' => 'en_camino']);
        $this->assertSame('en_camino', $pedido->refresh()->estado, 'un error de carga se corrige volviendo a «En camino»');
        $this->assertSame(70, Stock::totales()->first());
    }

    public function test_no_se_usan_clientes_dados_de_baja_pero_los_pedidos_viejos_se_siguen_editando(): void
    {
        $admin = $this->admin();
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('pendiente', 5, $admin->id));
        $this->cliente->update(['activo' => false]);

        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('pendiente', 5, $admin->id))
            ->assertSessionHasErrors('cliente_id');
        $this->actingAs($admin)->put(route('sistema.pedidos.update', Pedido::firstOrFail()), $this->datosPedido('en_preparacion', 5, $admin->id))
            ->assertSessionHasNoErrors();
    }

    public function test_vendedor_y_chofer_tienen_que_ser_usuarios_activos_del_rol_correcto(): void
    {
        $admin = $this->admin();
        $chofer = $this->usuario(['hoja_ruta' => 'editar'], chofer: true);

        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('pendiente', 5, $chofer->id))
            ->assertSessionHasErrors('vendedor_id');
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), [...$this->datosPedido('pendiente', 5, $admin->id), 'chofer_id' => $admin->id])
            ->assertSessionHasErrors('chofer_id');
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), [...$this->datosPedido('pendiente', 5, $admin->id), 'chofer_id' => $chofer->id])
            ->assertSessionHasNoErrors();
    }
}
