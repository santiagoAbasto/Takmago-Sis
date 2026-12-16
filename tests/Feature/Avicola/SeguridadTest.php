<?php

namespace Tests\Feature\Avicola;

use App\Enums\Sistema;
use App\Models\HojaRuta;
use App\Models\Pedido;
use App\Models\Role;
use App\Models\StockMovimiento;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SeguridadTest extends TestCase
{
    use CreaAvicola, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->crearBase();
    }

    public function test_un_usuario_dado_de_baja_pierde_la_sesion_en_cualquier_pantalla(): void
    {
        $user = $this->admin();
        $this->actingAs($user)->get(route('sistemas'))->assertOk();

        $user->update(['activo' => false]);

        $this->get(route('profile.edit'))->assertRedirect(route('login'));
        $this->assertGuest();
    }

    public function test_las_respuestas_llevan_cabeceras_de_seguridad(): void
    {
        $this->get(route('login'))
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('X-Frame-Options', 'SAMEORIGIN')
            ->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    }

    public function test_un_chofer_no_ve_ni_despacha_la_hoja_de_otro(): void
    {
        $chofer = $this->usuario(['hoja_ruta' => 'editar'], chofer: true);
        $otro = $this->usuario(['hoja_ruta' => 'editar'], chofer: true);
        $hoja = HojaRuta::create(['fecha' => '2026-12-10', 'deposito_id' => $this->deposito->id, 'chofer_id' => $otro->id, 'created_by' => $otro->id]);

        $this->actingAs($chofer)->get(route('sistema.hoja-ruta.show', $hoja))->assertForbidden();
        $this->actingAs($chofer)->post(route('sistema.hoja-ruta.despachar', $hoja))->assertForbidden();
        $this->actingAs($chofer)->post(route('sistema.hoja-ruta.cancelar', $hoja))->assertForbidden();
        $this->actingAs($otro)->get(route('sistema.hoja-ruta.show', $hoja))->assertOk();
    }

    public function test_un_chofer_solo_ve_sus_pedidos_en_la_hoja_de_ruta(): void
    {
        $chofer = $this->usuario(['hoja_ruta' => 'ver'], chofer: true);
        $otro = $this->usuario(['hoja_ruta' => 'ver'], chofer: true);
        foreach ([$chofer, $otro] as $c) {
            Pedido::create([...collect($this->datosPedido('para_despachar', 10, $this->admin()->id))->except('items')->all(), 'chofer_id' => $c->id, 'created_by' => $c->id]);
        }

        $this->actingAs($chofer)->get(route('sistema.hoja-ruta.index', ['fecha' => '2026-12-10']))
            ->assertInertia(fn ($page) => $page->has('pedidos', 1)->where('pedidos.0.chofer_id', $chofer->id));
    }

    public function test_nunca_queda_el_sistema_sin_administrador(): void
    {
        $admin = $this->admin();

        $this->actingAs($admin)->put(route('sistema.config.roles.update', $admin->role), ['permisos' => [...Role::todoEn(Sistema::Avicola, 'editar'), 'usuarios' => 'ver']]);
        $this->assertSame('editar', $admin->role->refresh()->nivel('usuarios'), 'el único rol administrador no pierde el permiso');

        $datos = ['name' => $admin->name, 'email' => $admin->email, 'role_id' => $admin->role_id, 'activo' => false];
        $this->actingAs($admin)->put(route('sistema.config.usuarios.update', $admin), $datos);
        $this->assertTrue($admin->refresh()->activo, 'nadie se da de baja a sí mismo');

        $otroRol = Role::create(['nombre' => 'Vendedor', 'permisos' => Role::todo('ver')]);
        $this->actingAs($admin)->put(route('sistema.config.usuarios.update', $admin), [...$datos, 'activo' => true, 'role_id' => $otroRol->id]);
        $this->assertSame($admin->role->id, $admin->refresh()->role_id, 'nadie se cambia el rol a sí mismo');
    }

    public function test_se_puede_dar_de_baja_a_un_administrador_si_queda_otro(): void
    {
        $admin = $this->admin();
        $otro = User::factory()->create(['role_id' => $admin->role_id]);

        $this->actingAs($admin)->put(route('sistema.config.usuarios.update', $otro), [
            'name' => $otro->name, 'email' => $otro->email, 'role_id' => $otro->role_id, 'activo' => false,
        ])->assertSessionHasNoErrors();

        $this->assertFalse($otro->refresh()->activo);
    }

    public function test_un_usuario_con_historial_se_da_de_baja_en_lugar_de_borrarse(): void
    {
        $admin = $this->admin();
        $operario = $this->usuario(['produccion' => 'editar']);
        StockMovimiento::create(['producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id, 'fecha_produccion' => '2026-12-01',
            'cajones' => 5, 'tipo' => 'produccion', 'turno' => 'manana', 'user_id' => $operario->id]);

        $this->actingAs($admin)->delete(route('sistema.config.usuarios.destroy', $operario));

        $this->assertFalse($operario->refresh()->activo);
        $this->assertSame($operario->id, StockMovimiento::firstOrFail()->user_id, 'la producción conserva quién la cargó');
    }

    public function test_nadie_borra_su_propia_cuenta_desde_ajustes(): void
    {
        $this->actingAs($this->admin())->delete('/settings/profile')->assertMethodNotAllowed();
    }

    public function test_el_csv_no_deja_formulas_que_excel_ejecute(): void
    {
        $this->producto->update(['nombre' => '=HYPERLINK("http://x","clic")']);
        $this->producir(5, now()->toDateString());

        $csv = $this->actingAs($this->admin())->get(route('sistema.produccion.export'))->streamedContent();

        $this->assertStringContainsString("'=HYPERLINK", $csv);
        $this->assertStringStartsWith("\u{FEFF}Fecha;Hora;", $csv);
    }

    public function test_el_respaldo_solo_corre_sobre_mysql(): void
    {
        $this->artisan('takmago:respaldar')->assertFailed();
    }
}
