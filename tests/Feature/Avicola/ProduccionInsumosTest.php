<?php

namespace Tests\Feature\Avicola;

use App\Models\Insumo;
use App\Models\InsumoMovimiento;
use App\Models\StockMovimiento;
use App\Support\Stock;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Ni la producción ni los insumos quedan en negativo por editar, borrar o consumir de más. */
class ProduccionInsumosTest extends TestCase
{
    use CreaAvicola, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->crearBase();
    }

    public function test_no_se_borra_ni_achica_produccion_que_ya_salio(): void
    {
        $admin = $this->admin();
        $this->actingAs($admin)->post(route('sistema.produccion.store'), [
            'producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id, 'turno' => 'manana', 'cajones' => 50,
        ]);
        $registro = StockMovimiento::where('tipo', 'produccion')->firstOrFail();
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('en_camino', 40, $admin->id));

        $this->actingAs($admin)->delete(route('sistema.produccion.destroy', $registro));
        $this->assertModelExists($registro);

        $datos = ['producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id, 'turno' => 'manana'];
        $this->actingAs($admin)->put(route('sistema.produccion.update', $registro), [...$datos, 'cajones' => 20])
            ->assertSessionHasErrors('cajones');
        $this->actingAs($admin)->put(route('sistema.produccion.update', $registro), [...$datos, 'cajones' => 45])
            ->assertSessionHasNoErrors();

        $this->assertSame(5, Stock::totales()->first());
    }

    public function test_no_se_consume_mas_insumo_del_que_hay(): void
    {
        $admin = $this->admin();
        $insumo = Insumo::create(['codigo' => 'M30', 'nombre' => 'Maples x30', 'categoria' => 'Maples', 'unidad' => 'pallets']);
        $mover = fn (string $tipo, float $cantidad) => $this->actingAs($admin)->post(route('sistema.ingreso-insumos.store'), [
            'insumo_id' => $insumo->id, 'deposito_id' => $this->deposito->id, 'tipo' => $tipo, 'cantidad' => $cantidad,
        ]);

        $mover('ingreso', 10)->assertSessionHasNoErrors();
        $mover('consumo', 15)->assertSessionHasErrors('cantidad');
        $mover('consumo', 10)->assertSessionHasNoErrors();

        $this->assertEquals(0, InsumoMovimiento::sum('cantidad'));
    }

    public function test_un_insumo_con_movimientos_se_da_de_baja_en_lugar_de_borrarse(): void
    {
        $admin = $this->admin();
        $insumo = Insumo::create(['codigo' => 'M30', 'nombre' => 'Maples x30', 'categoria' => 'Maples', 'unidad' => 'pallets']);
        InsumoMovimiento::create(['insumo_id' => $insumo->id, 'deposito_id' => $this->deposito->id, 'cantidad' => 3, 'tipo' => 'ingreso']);

        $this->actingAs($admin)->delete(route('sistema.config.insumos.destroy', $insumo));

        $this->assertFalse($insumo->refresh()->activo);
        $this->assertSame(1, InsumoMovimiento::count(), 'el historial no se pierde');
    }
}
