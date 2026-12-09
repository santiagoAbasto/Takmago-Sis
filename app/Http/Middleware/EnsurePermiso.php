<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

/** permiso:seccion — leer pide "ver" o "editar"; escribir pide "editar". */
class EnsurePermiso
{
    public function handle(Request $request, Closure $next, string $seccion): Response
    {
        $user = $request->user();

        if (! $user->activo) {
            Auth::guard('web')->logout();
            $request->session()->invalidate();

            return redirect()->route('login');
        }

        abort_unless($user->puede($seccion, ! $request->isMethodSafe()), 403, 'No tenés permiso para esta sección.');

        return $next($request);
    }
}
