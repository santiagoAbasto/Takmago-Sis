<?php

namespace Tests\Feature\Avicola;

use App\Models\Pedido;
use App\Models\User;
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

    public function test_solo_ver_no_permite_escribir(): void
    {
        $vendedor = $this->usuario(['stock' => 'ver']);

        $this->actingAs($vendedor)->put(route('sistema.stock.ajustar'), [
            'producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id, 'cajones' => 1,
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
