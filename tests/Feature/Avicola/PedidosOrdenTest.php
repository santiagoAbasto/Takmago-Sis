<?php

namespace Tests\Feature\Avicola;

use App\Models\Pedido;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

/** Filtro de fecha "Más reciente" del listado de pedidos. */
class PedidosOrdenTest extends TestCase
{
    use CreaAvicola, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->crearBase();
    }

    private function pedido(string $fecha, string $cargado): Pedido
    {
        $admin = $this->admin();
        $pedido = Pedido::create([...collect($this->datosPedido('pendiente', 1, $admin->id))->except('items')->all(), 'fecha' => $fecha, 'created_by' => $admin->id]);
        $pedido->forceFill(['created_at' => $cargado])->save();

        return $pedido;
    }

    public function test_mas_reciente_muestra_primero_el_ultimo_pedido_cargado(): void
    {
        Carbon::setTestNow('2026-12-11 12:00');
        $viejo = $this->pedido('2026-12-10 09:00', '2026-12-10 09:00');
        $deHace200Dias = $this->pedido('2026-05-25 09:00', '2026-05-25 09:00');
        // Se cargó recién, aunque la fecha del pedido sea de ayer temprano.
        $ultimo = $this->pedido('2026-12-10 08:00', '2026-12-11 11:30');

        $this->actingAs($this->admin())->get(route('sistema.pedidos.index', ['dias' => 'recientes']))
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->where('filtros.dias', 'recientes')
                ->where('pedidos.data.0.id', $ultimo->id)
                ->where('pedidos.data.1.id', $viejo->id)
                ->where('pedidos.data.2.id', $deHace200Dias->id));
    }

    public function test_los_otros_filtros_de_fecha_siguen_igual(): void
    {
        Carbon::setTestNow('2026-12-11 12:00');
        $this->pedido('2026-12-10 09:00', '2026-12-10 09:00');
        $this->pedido('2026-05-25 09:00', '2026-05-25 09:00');

        $this->actingAs($this->admin())->get(route('sistema.pedidos.index'))
            ->assertInertia(fn ($page) => $page->where('filtros.dias', '7')->has('pedidos.data', 1));
        $this->actingAs($this->admin())->get(route('sistema.pedidos.index', ['dias' => 'todos']))
            ->assertInertia(fn ($page) => $page->has('pedidos.data', 2));
    }
}
