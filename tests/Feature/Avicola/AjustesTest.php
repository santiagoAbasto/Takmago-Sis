<?php

namespace Tests\Feature\Avicola;

use App\Enums\Sistema;
use App\Models\Insumo;
use App\Models\InsumoMovimiento;
use App\Models\Role;
use App\Models\StockMovimiento;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** Trazabilidad de los ajustes manuales de stock: quién, cuándo, de cuánto a cuánto y por qué. */
class AjustesTest extends TestCase
{
    use CreaAvicola, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->crearBase();
    }

    public function test_un_ajuste_sin_motivo_no_se_guarda(): void
    {
        $insumo = Insumo::create(['codigo' => 'CIN', 'nombre' => 'Cinta', 'categoria' => 'Embalaje', 'unidad' => 'unidades']);
        $admin = $this->admin();

        $this->actingAs($admin)->put(route('sistema.stock.ajustar'), [
            'producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id, 'cajones' => 5, 'motivo' => '   ',
        ])->assertSessionHasErrors('motivo');
        $this->actingAs($admin)->put(route('sistema.stock.insumos.ajustar'), [
            'insumo_id' => $insumo->id, 'deposito_id' => $this->deposito->id, 'cantidad' => 5,
        ])->assertSessionHasErrors('motivo');

        $this->assertSame([0, 0], [StockMovimiento::count(), InsumoMovimiento::count()]);
    }

    public function test_el_listado_y_el_reporte_muestran_quien_de_cuanto_a_cuanto_y_por_que(): void
    {
        $admin = $this->admin();
        $insumo = Insumo::create(['codigo' => 'CIN', 'nombre' => 'Cinta', 'categoria' => 'Embalaje', 'unidad' => 'unidades']);
        InsumoMovimiento::create(['insumo_id' => $insumo->id, 'deposito_id' => $this->deposito->id, 'cantidad' => 8, 'tipo' => 'ingreso']);
        $this->producir(50, '2026-12-01');

        $this->actingAs($admin)->put(route('sistema.stock.ajustar'), [
            'producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id,
            'lotes' => [['fecha' => '2026-12-01', 'cajones' => 44]], 'motivo' => 'Se rompieron 6',
        ])->assertSessionHasNoErrors();
        $this->travel(1)->minutes();
        $this->actingAs($admin)->put(route('sistema.stock.insumos.ajustar'), [
            'insumo_id' => $insumo->id, 'deposito_id' => $this->deposito->id, 'cantidad' => 10.5, 'motivo' => 'Recuento',
        ])->assertSessionHasNoErrors();

        // El ingreso y la producción no son ajustes: solo se listan los dos de arriba, del más nuevo al más viejo.
        $esperado = fn (Assert $page, string $lista) => $page->has($lista, 2)
            ->where("$lista.0.codigo", 'CIN')->where("$lista.0.motivo", 'Recuento')
            ->where("$lista.0.antes", 8)->where("$lista.0.cambio", 2.5)
            ->where("$lista.1.codigo", 'B1')->where("$lista.1.motivo", 'Se rompieron 6')->where("$lista.1.lote", '2026-12-01')
            ->where("$lista.1.antes", 50)->where("$lista.1.cambio", -6)->where("$lista.1.usuario", $admin->name);
        $this->actingAs($admin)->get(route('sistema.ajustes.index'))->assertInertia(fn (Assert $page) => $esperado($page, 'ajustes'));
        // El reporte abre en mañana, que no tiene ajustes: muestra los últimos 30 días.
        $this->actingAs($admin)->get(route('sistema.reporte.index'))->assertInertia(fn (Assert $page) => $esperado($page, 'ajustes.filas'));

        $csv = $this->actingAs($admin)->get(route('sistema.ajustes.export'))->assertOk()->streamedContent();
        $this->assertStringContainsString('Se rompieron 6', $csv);

        // Fuera del período no aparecen.
        $this->actingAs($admin)->get(route('sistema.ajustes.index', ['desde' => '2026-01-01', 'hasta' => '2026-01-31']))
            ->assertInertia(fn (Assert $page) => $page->has('ajustes', 0));
    }

    public function test_sin_permiso_no_ve_los_ajustes_en_el_reporte(): void
    {
        $vendedor = $this->usuario(['reporte' => 'ver', 'stock' => 'ver']);

        $this->actingAs($vendedor)->get(route('sistema.reporte.index'))->assertInertia(fn (Assert $page) => $page->where('ajustes', null));
        $this->actingAs($vendedor)->get(route('sistema.ajustes.index'))->assertForbidden();
    }

    public function test_la_migracion_deja_ajustar_solo_a_los_roles_de_rango_alto(): void
    {
        $crear = function (string $nombre, string $stock, string $usuarios) {
            $permisos = Role::todo('ninguno');
            $permisos['usuarios'] = $usuarios;
            $permisos['avicola']['stock'] = $stock;
            unset($permisos['avicola']['ajustes'], $permisos['recyclamen']['ajustes']);

            return Role::create(['nombre' => $nombre, 'permisos' => $permisos])->id;
        };
        $encargado = $crear('Encargado', 'editar', 'ver');
        $jefe = $crear('Jefe de depósito', 'editar', 'ninguno');
        $vendedor = $crear('Vendedor', 'ver', 'ninguno');
        Sistema::Recyclamen->usar(fn () => Insumo::create(['codigo' => 'B17G', 'nombre' => 'Bolsas R17', 'categoria' => 'Pallets y bolsas', 'unidad' => 'unidades', 'stock_minimo' => 1]));

        (require database_path('migrations/2026_12_27_110000_permiso_de_ajustes_y_minimo_de_bolsas.php'))->up();

        $nivel = fn (int $id, Sistema $s = Sistema::Avicola) => Role::findOrFail($id)->nivel('ajustes', $s);
        $this->assertSame(['editar', 'ver', 'ninguno'], [$nivel($encargado), $nivel($jefe), $nivel($vendedor)]);
        $this->assertSame('ninguno', $nivel($encargado, Sistema::Recyclamen));
        $this->assertEquals(12000, DB::table('insumos')->where('codigo', 'B17G')->value('stock_minimo'));
    }
}
