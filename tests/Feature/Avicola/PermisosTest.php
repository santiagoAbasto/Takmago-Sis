<?php

namespace Tests\Feature\Avicola;

use App\Enums\Sistema;
use App\Models\Pedido;
use App\Models\User;
use App\Support\InicioSistema;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PermisosTest extends TestCase
{
    use CreaAvicola, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->crearBase();
    }

    public function test_sin_acceso_a_una_seccion_da_403(): void
    {
        $operario = $this->usuario(['produccion' => 'editar']);

        $this->actingAs($operario)->get(route('sistema.pedidos.index'))->assertForbidden();
    }

    public function test_entrar_al_sistema_lleva_a_la_primera_seccion_permitida(): void
    {
        $operario = $this->usuario(['produccion' => 'editar']);

        $this->actingAs($operario)->get(route('sistema.inicio'))
            ->assertRedirect(route('sistema.produccion.create'));
    }

    public function test_entrar_al_sistema_respeta_el_orden_del_menu(): void
    {
        $vendedor = $this->usuario(['stock' => 'ver', 'pedidos' => 'ver']);

        $this->actingAs($vendedor)->get(route('sistema.inicio'))
            ->assertRedirect(route('sistema.pedidos.index'));
    }

    public function test_si_puede_dashboard_entra_por_el_dashboard(): void
    {
        $this->actingAs($this->admin())->get(route('sistema.inicio'))
            ->assertRedirect(route('sistema.dashboard'));
    }

    public function test_una_seccion_global_tambien_sirve_de_entrada(): void
    {
        $administrador = $this->usuario(['usuarios' => 'ver']);

        $this->actingAs($administrador)->get(route('sistema.inicio'))
            ->assertRedirect(route('sistema.config.usuarios.index'));
    }

    public function test_sin_ninguna_seccion_no_entra_al_sistema(): void
    {
        $this->actingAs($this->usuario())->get(route('sistema.inicio'))->assertForbidden();
    }

    public function test_toda_seccion_del_menu_tiene_pantalla_de_entrada(): void
    {
        foreach (Sistema::cases() as $sistema) {
            $sinEntrada = array_diff(array_keys($sistema->secciones()), InicioSistema::secciones());

            $this->assertSame([], array_values($sinEntrada), "Secciones sin entrada en {$sistema->nombre()}: ".implode(', ', $sinEntrada));
        }
    }

    public function test_solo_ver_no_permite_escribir(): void
    {
        // Ni con todo el stock: ajustarlo a mano pide el permiso de Ajustes.
        $vendedor = $this->usuario(['stock' => 'editar', 'ajustes' => 'ver']);

        $this->actingAs($vendedor)->put(route('sistema.stock.ajustar'), [
            'producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id, 'cajones' => 1, 'motivo' => 'Recuento',
        ])->assertForbidden();
    }

    public function test_un_usuario_dado_de_baja_no_puede_entrar(): void
    {
        $user = User::factory()->create(['activo' => false]);

        $this->post(route('login.store'), ['email' => $user->email, 'password' => 'password']);

        $this->assertGuest();
    }

    public function test_un_chofer_no_cambia_pedidos_de_otro_chofer(): void
    {
        $chofer = $this->usuario(['hoja_ruta' => 'editar'], chofer: true);
        $otro = $this->usuario(['hoja_ruta' => 'editar'], chofer: true);
        $pedido = Pedido::create([...collect($this->datosPedido('para_despachar', 10, $otro->id))->except('items')->all(), 'chofer_id' => $otro->id, 'created_by' => $otro->id]);

        $this->actingAs($chofer)->patch(route('sistema.hoja-ruta.estado', $pedido), ['estado' => 'entregado'])->assertForbidden();
    }
}
