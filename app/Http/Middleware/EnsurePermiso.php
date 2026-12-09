<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** permiso:seccion — leer pide "ver" o "editar"; escribir pide "editar". */
class EnsurePermiso
{
    public function handle(Request $request, Closure $next, string $seccion): Response
    {
        // Los usuarios dados de baja ya salieron en EnsureActivo.
        abort_unless($request->user()->puede($seccion, ! $request->isMethodSafe()), 403, 'No tenés permiso para esta sección.');

        return $next($request);
    }
}
