<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Feature\Avicola\CreaAvicola;
use Tests\TestCase;

/**
 * En el servidor NGINX atiende el HTTPS y le pasa el pedido a Apache por HTTP. Si Laravel cree que la conexión
 * es HTTP, guarda la URL a la que se quería entrar como http:// y después del login redirige ahí: el navegador
 * bloquea ese pedido (contenido mixto) y la pantalla de login no avanza.
 */
class HttpsDetrasDelProxyTest extends TestCase
{
    use CreaAvicola, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config(['app.url' => 'https://takmago.test']);
    }

    public function test_la_url_guardada_antes_del_login_sale_con_https()
    {
        $this->get('http://takmago.test/sistemas')->assertRedirect();

        $this->assertStringStartsWith('https://', session('url.intended'));
    }

    public function test_cerrar_sesion_y_volver_a_entrar_redirige_con_https()
    {
        $user = User::factory()->create();

        $this->actingAs($user)->post('http://takmago.test/logout');
        $this->get('http://takmago.test/')->assertRedirect();
        $this->get('http://takmago.test/sistemas')->assertRedirect();

        $response = $this->post('http://takmago.test/login', [
            'email' => $user->email,
            'password' => 'password',
        ]);

        $this->assertAuthenticatedAs($user);
        $this->assertStringStartsWith('https://', $response->headers->get('Location'));
    }

    public function test_el_409_de_inertia_por_version_vieja_manda_a_https()
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->get('http://takmago.test/sistemas', [
            'X-Inertia' => 'true',
            'X-Inertia-Version' => 'version-vieja',
        ]);

        $response->assertStatus(409);
        $this->assertStringStartsWith('https://', $response->headers->get('X-Inertia-Location'));
    }

    public function test_un_formulario_con_errores_vuelve_a_la_pantalla_con_https()
    {
        $admin = $this->admin();

        // Sin Referer, back() usa la última URL guardada en la sesión: tiene que ser https.
        $this->actingAs($admin)->get('http://takmago.test/avicola/configuracion/clientes')->assertOk();
        $response = $this->actingAs($admin)->post('http://takmago.test/avicola/configuracion/clientes', []);

        $response->assertSessionHasErrors('nombre');
        $this->assertSame('https://takmago.test/avicola/configuracion/clientes', $response->headers->get('Location'));
    }

    public function test_un_formulario_guardado_vuelve_a_la_pantalla_con_https()
    {
        $admin = $this->admin();

        $this->actingAs($admin)->get('http://takmago.test/avicola/configuracion/clientes')->assertOk();
        $response = $this->actingAs($admin)->post('http://takmago.test/avicola/configuracion/clientes', ['nombre' => 'Coto', 'localidad' => 'Morón', 'lat' => -34.65, 'lng' => -58.62]);

        $response->assertSessionHasNoErrors();
        $this->assertSame('https://takmago.test/avicola/configuracion/clientes', $response->headers->get('Location'));
    }

    public function test_con_app_url_http_no_se_toca_el_esquema()
    {
        config(['app.url' => 'http://takmago.test']);

        $this->get('http://takmago.test/sistemas')->assertRedirect();

        $this->assertStringStartsWith('http://', session('url.intended'));
    }
}
