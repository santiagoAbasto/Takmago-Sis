<?php

namespace App\Http\Middleware;

use App\Enums\Sistema;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\URL;
use Symfony\Component\HttpFoundation\Response;

/**
 * Rutas bajo /{sistema}: el sistema ya quedó fijado al resolver el parámetro (AppServiceProvider), así que los
 * modelos con DelSistema solo ven lo suyo, incluso al resolver los {pedido}, {hojaRuta}... de la URL.
 * Acá se saca el parámetro (los controladores no lo reciben), se deja por defecto para route() y se exige acceso.
 */
class EnsureSistema
{
    public function handle(Request $request, Closure $next): Response
    {
        $sistema = $request->route('sistema');
        abort_unless($sistema instanceof Sistema, 404);
        abort_unless($request->user()?->accedeA($sistema), 403, "No tenés acceso a {$sistema->nombre()}.");

        $request->route()->forgetParameter('sistema');
        URL::defaults(['sistema' => $sistema->value]);

        try {
            return $next($request);
        } finally {
            // Un mismo proceso puede atender otra cosa después (colas, tests): no queda "dentro" del sistema.
            Sistema::fijar(null);
        }
    }
}
