<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * En el servidor NGINX atiende el HTTPS y le pasa el pedido a Apache por HTTP, así que Laravel cree que la conexión
 * es HTTP. URL::forceScheme arregla los links que arma Laravel, pero no el pedido en sí: la URL a la que se quería
 * entrar antes del login (url.intended) y la recarga que pide Inertia cuando cambió la versión salían con http://, y
 * el navegador bloquea ese pedido desde una página segura (el login quedaba quieto hasta recargar a mano).
 * Si APP_URL es https, el pedido se toma como seguro.
 */
class HttpsDetrasDelProxy
{
    public function handle(Request $request, Closure $next): Response
    {
        if (str_starts_with((string) config('app.url'), 'https://')) {
            $request->server->set('HTTPS', 'on');
        }

        return $next($request);
    }
}
