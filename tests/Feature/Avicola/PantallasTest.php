<?php

namespace Tests\Feature\Avicola;

use App\Models\HojaRuta;
use App\Models\Pedido;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Cada pantalla abre con datos, y quien no tiene acceso a una sección no la ve. */
class PantallasTest extends TestCase
{
    use CreaAvicola, RefreshDatabase;

    public function test_todas_las_pantallas_abren(): void
    {
        $this->crearBase();
        $admin = $this->admin();
        $this->producir(100, '2026-12-01');
        $this->actingAs($admin)->post(route('avicola.pedidos.store'), $this->datosPedido('para_despachar', 10, $admin->id));
        $pedido = Pedido::firstOrFail();
        $this->actingAs($admin)->post(route('avicola.hoja-ruta.store'), ['pedidos' => [$pedido->id], 'deposito_id' => $this->deposito->id, 'fecha' => '2026-12-10']);

        $rutas = [
            route('sistemas'), route('profile.edit'),
            route('avicola.dashboard'), route('avicola.pedidos.index'), route('avicola.pedidos.create'), route('avicola.pedidos.edit', $pedido),
            route('avicola.hoja-ruta.index'), route('avicola.hoja-ruta.show', HojaRuta::firstOrFail()),
            route('avicola.produccion.create'), route('avicola.produccion.index'), route('avicola.produccion.export'),
            route('avicola.ingreso-insumos.create'), route('avicola.ingreso-insumos.index'),
            route('avicola.stock.index'), route('avicola.stock.insumos'),
            route('avicola.reporte.index'), route('avicola.reporte.export'),
            route('avicola.config.index'),
            ...array_map(fn ($s) => route("avicola.config.{$s}.index"), ['usuarios', 'roles', 'productos', 'clientes', 'depositos', 'insumos']),
        ];

        foreach ($rutas as $url) {
            $this->actingAs($admin)->get($url)->assertOk();
        }
    }

    public function test_sin_permiso_no_se_entra_a_ninguna_seccion(): void
    {
        $this->crearBase();
        $nadie = $this->usuario();

        foreach (['avicola.dashboard', 'avicola.pedidos.index', 'avicola.hoja-ruta.index', 'avicola.produccion.create', 'avicola.ingreso-insumos.create',
            'avicola.stock.index', 'avicola.reporte.index', 'avicola.config.usuarios.index', 'avicola.config.roles.index'] as $ruta) {
            $this->actingAs($nadie)->get(route($ruta))->assertForbidden();
        }
    }
}
