<?php

namespace Tests\Feature\Avicola;

use App\Models\Deposito;
use App\Models\HojaRuta;
use App\Models\Pedido;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Cada pantalla abre con datos, y quien no tiene acceso a una sección no la ve. */
class PantallasTest extends TestCase
{
    use CreaAvicola, RefreshDatabase;

    public function test_la_hoja_de_ruta_muestra_todos_los_depositos_aunque_esten_en_cero(): void
    {
        $this->crearBase();
        $otro = Deposito::create(['nombre' => 'Moreno', 'tipo' => 'distribucion', 'lat' => -34.6, 'lng' => -58.8]);

        $this->actingAs($this->admin())->get(route('sistema.hoja-ruta.index', ['fecha' => '2026-12-10']))
            ->assertInertia(fn ($page) => $page
                ->where('totalDia', 0)
                ->has('tabsDeposito', 2)
                ->where('tabsDeposito.0.nombre', $this->deposito->nombre)->where('tabsDeposito.0.total', 0)
                ->where('tabsDeposito.1.nombre', $otro->nombre)->where('tabsDeposito.1.total', 0));
    }

    public function test_la_hoja_de_ruta_muestra_lo_pendiente_aunque_la_entrega_ya_haya_pasado(): void
    {
        $this->crearBase();
        $admin = $this->admin();
        $this->producir(100, '2026-12-01');
        // Tres pedidos con entrega el 10/12: uno suelto, uno ya en una hoja y uno entregado.
        foreach (['para_despachar', 'para_despachar', 'para_despachar'] as $estado) {
            $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido($estado, 10, $admin->id));
        }
        [$suelto, $enHoja, $entregado] = Pedido::orderBy('id')->get()->all();
        $this->actingAs($admin)->post(route('sistema.hoja-ruta.store'), ['pedidos' => [$enHoja->id, $entregado->id], 'deposito_id' => $this->deposito->id, 'fecha' => '2026-12-10']);
        $this->actingAs($admin)->post(route('sistema.hoja-ruta.despachar', HojaRuta::firstOrFail()));
        $this->actingAs($admin)->patch(route('sistema.hoja-ruta.estado', $entregado->refresh()), ['estado' => 'entregado']);

        // Vista del 16/12 (después de la entrega): figura lo que no se entregó, tenga o no hoja.
        $this->actingAs($admin)->get(route('sistema.hoja-ruta.index', ['fecha' => '2026-12-16']))
            ->assertInertia(fn ($page) => $page
                ->where('totalDia', 2)
                ->where('pedidos', fn ($pedidos) => collect($pedidos)->pluck('id')->sort()->values()->all() === [$suelto->id, $enHoja->id])
                ->where('hojas.0.estado', 'despachada')->where('hojas.0.pedidos_count', 2));

        // Antes de su fecha de entrega no aparecen.
        $this->actingAs($admin)->get(route('sistema.hoja-ruta.index', ['fecha' => '2026-12-09']))
            ->assertInertia(fn ($page) => $page->where('totalDia', 0));
    }

    public function test_todas_las_pantallas_abren(): void
    {
        $this->crearBase();
        $admin = $this->admin();
        $this->producir(100, '2026-12-01');
        $this->actingAs($admin)->post(route('sistema.pedidos.store'), $this->datosPedido('para_despachar', 10, $admin->id));
        $pedido = Pedido::firstOrFail();
        $this->actingAs($admin)->post(route('sistema.hoja-ruta.store'), ['pedidos' => [$pedido->id], 'deposito_id' => $this->deposito->id, 'fecha' => '2026-12-10']);

        $rutas = [
            route('sistemas'), route('profile.edit'),
            route('sistema.dashboard'), route('sistema.pedidos.index'), route('sistema.pedidos.create'), route('sistema.pedidos.edit', $pedido),
            route('sistema.hoja-ruta.index'), route('sistema.hoja-ruta.show', HojaRuta::firstOrFail()),
            route('sistema.produccion.create'), route('sistema.produccion.index'), route('sistema.produccion.export'),
            route('sistema.ingreso-insumos.create'), route('sistema.ingreso-insumos.index'),
            route('sistema.stock.index'), route('sistema.stock.insumos'),
            route('sistema.reporte.index'), route('sistema.reporte.export'),
            route('sistema.config.index'),
            ...array_map(fn ($s) => route("sistema.config.{$s}.index"), ['usuarios', 'roles', 'productos', 'clientes', 'depositos', 'insumos']),
        ];

        foreach ($rutas as $url) {
            $this->actingAs($admin)->get($url)->assertOk();
        }
    }

    public function test_sin_permiso_no_se_entra_a_ninguna_seccion(): void
    {
        $this->crearBase();
        $nadie = $this->usuario();

        foreach (['sistema.dashboard', 'sistema.pedidos.index', 'sistema.hoja-ruta.index', 'sistema.produccion.create', 'sistema.ingreso-insumos.create',
            'sistema.stock.index', 'sistema.reporte.index', 'sistema.config.usuarios.index', 'sistema.config.roles.index'] as $ruta) {
            $this->actingAs($nadie)->get(route($ruta))->assertForbidden();
        }
    }
}
