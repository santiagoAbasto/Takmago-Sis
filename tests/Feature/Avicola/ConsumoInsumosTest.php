<?php

namespace Tests\Feature\Avicola;

use App\Enums\Sistema;
use App\Models\Insumo;
use App\Models\InsumoMovimiento;
use App\Models\Pedido;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Avícola descuenta los insumos con descuento automático al cargar el pedido. */
class ConsumoInsumosTest extends TestCase
{
    use CreaAvicola, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->crearBase();
    }

    private function insumo(string $nombre, bool $automatico, float $porCajon): Insumo
    {
        $this->actingAs($this->admin())->post(route('sistema.config.insumos.store'), [
            'nombre' => $nombre,
            'categoria' => Sistema::Avicola->categoriasInsumo()[0],
            'unidad' => Sistema::Avicola->unidadesInsumo()[0],
            'descuento_automatico' => $automatico,
            'consumos' => [['producto_id' => $this->producto->id, 'cantidad' => $porCajon], ['producto_id' => $this->producto->id + 999, 'cantidad' => null]],
        ])->assertSessionHasErrors('consumos.1.producto_id');

        $this->actingAs($this->admin())->post(route('sistema.config.insumos.store'), [
            'nombre' => $nombre,
            'categoria' => Sistema::Avicola->categoriasInsumo()[0],
            'unidad' => Sistema::Avicola->unidadesInsumo()[0],
            'descuento_automatico' => $automatico,
            'consumos' => [['producto_id' => $this->producto->id, 'cantidad' => $porCajon]],
        ])->assertSessionHasNoErrors();

        return Insumo::query()->where('nombre', $nombre)->firstOrFail();
    }

    public function test_el_pedido_descuenta_los_insumos_automaticos_y_los_devuelve_al_cancelarse(): void
    {
        $this->producir(100, '2026-12-01');
        $caja = $this->insumo('Caja 40x30', true, 1);
        $cinta = $this->insumo('Cinta', false, 2);
        $this->assertDatabaseHas('insumo_consumos', ['insumo_id' => $caja->id, 'producto_id' => $this->producto->id]);
        $admin = $this->admin();
        $usado = fn (Insumo $i) => (float) InsumoMovimiento::query()->where('insumo_id', $i->id)->sum('cantidad');

        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('pendiente', 30, $admin->id))->assertSessionHasNoErrors();
        $pedido = Pedido::firstOrFail();
        $this->assertSame(-30.0, $usado($caja), 'una caja por cajón');
        $this->assertSame(0.0, $usado($cinta), 'sin el descuento prendido no se descuenta');
        $this->assertSame('consumo', InsumoMovimiento::query()->where('pedido_id', $pedido->id)->value('tipo'));

        $this->actingAs($admin)->put(route('sistema.pedidos.update', $pedido), $this->datosPedido('pendiente', 10, $admin->id));
        $this->assertSame(-10.0, $usado($caja), 'editar recalcula');

        $this->actingAs($admin)->put(route('sistema.pedidos.update', $pedido), $this->datosPedido('cancelado', 10, $admin->id));
        $this->assertSame(0.0, $usado($caja), 'cancelar devuelve');

        $this->actingAs($admin)->put(route('sistema.pedidos.update', $pedido), $this->datosPedido('pendiente', 10, $admin->id));
        $this->actingAs($admin)->delete(route('sistema.pedidos.destroy', $pedido));
        $this->assertSame(0.0, $usado($caja), 'borrar devuelve');
    }

    public function test_la_produccion_de_avicola_no_descuenta_insumos(): void
    {
        $caja = $this->insumo('Caja 40x30', true, 1);
        $this->actingAs($this->admin())->post(route('sistema.produccion.store'), [
            'producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id, 'turno' => 'manana', 'cajones' => 20,
        ])->assertSessionHasNoErrors();

        $this->assertSame(0, InsumoMovimiento::query()->where('insumo_id', $caja->id)->count());
    }
}
