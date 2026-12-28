<?php

namespace App\Http\Middleware;

use App\Enums\Sistema;
use App\Models\Role;
use App\Support\Reposicion;
use Illuminate\Http\Request;
use Inertia\Middleware;

class HandleInertiaRequests extends Middleware
{
    /**
     * The root template that's loaded on the first page visit.
     *
     * @see https://inertiajs.com/server-side-setup#root-template
     *
     * @var string
     */
    protected $rootView = 'app';

    /**
     * Determines the current asset version.
     *
     * @see https://inertiajs.com/asset-versioning
     */
    public function version(Request $request): ?string
    {
        return parent::version($request);
    }

    /**
     * Define the props that are shared by default.
     *
     * @see https://inertiajs.com/shared-data
     *
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        return [
            ...parent::share($request),
            'name' => config('app.name'),
            'auth' => [
                'user' => fn () => ($user = $request->user()?->loadMissing('role')) ? [
                    'id' => $user->id,
                    'name' => $user->name,
                    'email' => $user->email,
                    'rol' => $user->role?->nombre,
                    'es_chofer' => $user->esChofer(),
                    'deposito_id' => $user->deposito_id,
                    'turno' => $user->turno,
                    // Los del sistema en el que está (en el hub, solo los globales).
                    'permisos' => ($sistema = Sistema::actual())
                        ? ($user->role?->permisosEn($sistema) ?? Role::todoEn($sistema, 'ninguno'))
                        : array_map(fn ($s) => $user->role?->nivel($s) ?? 'ninguno', array_combine(array_keys(Sistema::GLOBALES), array_keys(Sistema::GLOBALES))),
                    'sistemas' => array_values(array_map(fn (Sistema $s) => $s->value, array_filter(Sistema::cases(), fn (Sistema $s) => $user->accedeA($s)))),
                ] : null,
            ],
            'sistema' => fn () => Sistema::actual()?->paraVista(),
            // Alarma de stock mínimo: cuántos artículos hay que reponer, a la vista desde cualquier pantalla.
            'avisosStock' => fn () => Sistema::actual() && $request->user()?->puede('stock') ? Reposicion::total() : 0,
            'sidebarOpen' => ! $request->hasCookie('sidebar_state') || $request->cookie('sidebar_state') === 'true',
        ];
    }
}
