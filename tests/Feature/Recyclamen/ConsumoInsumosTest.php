<?php

namespace Tests\Feature\Recyclamen;

use App\Enums\Sistema;
use App\Models\Deposito;
use App\Models\Insumo;
use App\Models\InsumoMovimiento;
use App\Models\Producto;
use App\Models\Role;
use App\Models\StockMovimiento;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\URL;
use Tests\TestCase;

/** Recyclamen descuenta los insumos con descuento automático al cargar la producción. */
class ConsumoInsumosTest extends TestCase
{
    use RefreshDatabase;

    private Producto $producto;

    private Insumo $tinta;

    protected function setUp(): void
    {
        parent::setUp();
        URL::defaults(['sistema' => 'recyclamen']);

        Sistema::Recyclamen->usar(function () {
            Deposito::create(['nombre' => 'Depósito Recyclamen', 'tipo' => 'productivo', 'lat' => -34.65, 'lng' => -59.43]);
            $this->producto = Producto::create(['codigo' => 'R17VI', 'nombre' => 'R17 Violeta', 'categoria' => 'violeta', 'medida' => 'R17', 'cajones_por_pallet' => 28, 'maples_por_cajon' => 125]);
            $this->tinta = Insumo::create(['codigo' => 'VIO', 'nombre' => 'Violeta', 'categoria' => 'Tintas', 'unidad' => 'litros', 'descuento_automatico' => true]);
            // Medio litro por paquete de 125 maples.
            $this->tinta->consumos()->sync([$this->producto->id => ['cantidad' => 0.5]]);
        });
    }

    private function admin(): User
    {
        return User::factory()->create(['role_id' => Role::create(['nombre' => 'Admin '.uniqid(), 'permisos' => Role::todo('editar')])->id]);
    }

    public function test_la_produccion_descuenta_por_paquete_y_se_corrige_con_ella(): void
    {
        $admin = $this->admin();
        $usado = fn () => Sistema::Recyclamen->usar(fn () => (float) InsumoMovimiento::query()->where('insumo_id', $this->tinta->id)->sum('cantidad'));

        // 4 paquetes + 50 maples sueltos = 4,4 paquetes.
        $this->actingAs($admin)->post(route('sistema.produccion.store'), [
            'producto_id' => $this->producto->id, 'turno' => 'manana', 'cajones' => 4, 'unidades' => 50,
        ])->assertSessionHasNoErrors();
        $this->assertSame(-2.2, $usado());

        $produccion = Sistema::Recyclamen->usar(fn () => StockMovimiento::query()->where('tipo', 'produccion')->firstOrFail());
        $this->actingAs($admin)->put(route('sistema.produccion.update', $produccion), [
            'producto_id' => $this->producto->id, 'turno' => 'manana', 'cajones' => 6,
        ])->assertSessionHasNoErrors();
        $this->assertSame(-3.0, $usado(), 'corregir la producción recalcula');

        $this->actingAs($admin)->delete(route('sistema.produccion.destroy', $produccion));
        $this->assertSame(0.0, $usado(), 'borrarla devuelve');
    }

    public function test_sin_el_descuento_prendido_no_descuenta(): void
    {
        Sistema::Recyclamen->usar(fn () => $this->tinta->update(['descuento_automatico' => false]));

        $this->actingAs($this->admin())->post(route('sistema.produccion.store'), [
            'producto_id' => $this->producto->id, 'turno' => 'manana', 'cajones' => 4,
        ])->assertSessionHasNoErrors();

        $this->assertSame(0, Sistema::Recyclamen->usar(fn () => InsumoMovimiento::query()->count()));
    }
}
