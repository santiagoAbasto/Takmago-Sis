<?php

namespace Tests\Feature\Recyclamen;

use App\Enums\Sistema;
use App\Models\Cliente;
use App\Models\Deposito;
use App\Models\HojaRuta;
use App\Models\Pedido;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\URL;
use Tests\TestCase;

/** "Recalcular ruta": recorrido por calles con OSRM (simulado), desvíos arrastrados y respaldo en línea recta. */
class RuteoTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private HojaRuta $hoja;

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.ruteo.url' => 'https://osrm.test']);
        URL::defaults(['sistema' => 'recyclamen']);
        $this->admin = User::factory()->create(['role_id' => Role::create(['nombre' => 'Admin', 'permisos' => Role::todo('editar')])->id]);

        $this->hoja = Sistema::Recyclamen->usar(function () {
            $deposito = Deposito::create(['nombre' => 'Depósito Recyclamen', 'tipo' => 'productivo', 'lat' => -34.6515, 'lng' => -59.4307]);
            $hoja = HojaRuta::create(['fecha' => '2026-12-10', 'deposito_id' => $deposito->id, 'created_by' => $this->admin->id]);

            foreach ([[-34.5886, -58.6392], [-34.6466, -58.7896]] as $i => [$lat, $lng]) {
                Pedido::create([
                    'fecha' => now(), 'fecha_entrega' => '2026-12-10', 'estado' => 'para_despachar', 'vendedor_id' => $this->admin->id, 'created_by' => $this->admin->id,
                    'cliente_id' => Cliente::create(['nombre' => "Cliente {$i}", 'lat' => $lat, 'lng' => $lng])->id,
                    'hoja_ruta_id' => $hoja->id, 'orden_ruta' => $i + 1,
                ]);
            }

            return $hoja;
        });
    }

    /** Respuesta de OSRM para N puntos: una línea que pasa por cada uno y un leg de 10 km / 10 min entre cada par. */
    private function osrm(): void
    {
        Http::fake(['osrm.test/*' => function (Request $request) {
            preg_match('#/driving/([^?]+)#', $request->url(), $m);
            $puntos = array_map(fn ($p) => array_map('floatval', explode(',', $p)), explode(';', urldecode($m[1])));

            return Http::response([
                'code' => 'Ok',
                'routes' => [[
                    'geometry' => ['coordinates' => $puntos],
                    'legs' => array_fill(0, count($puntos) - 1, ['distance' => 10000, 'duration' => 600]),
                ]],
                'waypoints' => array_map(fn ($p) => ['location' => $p], $puntos),
            ]);
        }]);
    }

    public function test_recalcula_por_calles_pasando_por_los_desvios(): void
    {
        $this->osrm();

        $this->actingAs($this->admin)->post(route('sistema.hoja-ruta.recalcular', ['hojaRuta' => $this->hoja->id]), [
            'desvios' => [['tramo' => 1, 'lat' => -34.62, 'lng' => -58.70]],
        ])->assertSessionHasNoErrors();

        $ruta = $this->hoja->refresh()->ruta;
        $this->assertSame('osrm', $ruta['motor']);
        $this->assertCount(4, $ruta['paradas'], 'depósito, dos clientes y la vuelta');
        $this->assertCount(3, $ruta['tramos']);
        // El tramo 1 pasa por el desvío: son dos legs de OSRM sumados.
        $this->assertSame([10000, 20000, 10000], array_column($ruta['tramos'], 'metros'));
        $this->assertSame([0, 1, 3, 4], $ruta['cortes']);
        $this->assertCount(1, $this->hoja->desvios);
        Http::assertSent(fn (Request $r) => str_contains(urldecode($r->url()), '-58.7,-34.62'));
    }

    public function test_si_el_motor_falla_queda_en_linea_recta(): void
    {
        Http::fake(['osrm.test/*' => Http::response('caído', 503)]);

        $this->actingAs($this->admin)->post(route('sistema.hoja-ruta.recalcular', ['hojaRuta' => $this->hoja->id]))
            ->assertSessionHasNoErrors();

        $ruta = $this->hoja->refresh()->ruta;
        $this->assertSame('recta', $ruta['motor']);
        $this->assertCount(3, $ruta['tramos']);
        $this->assertGreaterThan(0, $ruta['tramos'][0]['segundos']);
    }

    public function test_cambiar_el_orden_borra_los_desvios_y_recalcula(): void
    {
        $this->osrm();
        $this->hoja->update(['desvios' => [['tramo' => 0, 'lat' => -34.6, 'lng' => -59.0]]]);
        $ids = $this->hoja->pedidos()->withoutGlobalScopes()->orderBy('orden_ruta')->pluck('id')->reverse()->values()->all();

        $this->actingAs($this->admin)->put(route('sistema.hoja-ruta.update', ['hojaRuta' => $this->hoja->id]), ['orden' => $ids])
            ->assertSessionHasNoErrors();

        $this->hoja->refresh();
        $this->assertNull($this->hoja->desvios);
        $this->assertSame([null, ...$ids, null], $this->hoja->ruta['paradas']);
    }

    public function test_el_desvio_tiene_que_caer_en_un_tramo_que_existe(): void
    {
        $this->osrm();
        $this->actingAs($this->admin)->get(route('sistema.hoja-ruta.show', ['hojaRuta' => $this->hoja->id]))->assertOk();

        $this->actingAs($this->admin)->post(route('sistema.hoja-ruta.recalcular', ['hojaRuta' => $this->hoja->id]), [
            'desvios' => [['tramo' => 9, 'lat' => -34.6, 'lng' => -59.0]],
        ])->assertSessionHasErrors('desvios.0.tramo');
    }
}
