<?php

namespace App\Providers;

use App\Enums\Sistema;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Date;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\ServiceProvider;
use Illuminate\Validation\Rules\Password;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        $this->configureDefaults();

        // El {sistema} de la URL se resuelve antes que los demás parámetros: así {pedido}, {hojaRuta}... ya se buscan
        // solo entre los registros de ese sistema (DelSistema) y un id de otro sistema da 404.
        Route::bind('sistema', function (string $valor) {
            $sistema = Sistema::tryFrom($valor) ?? abort(404);
            Sistema::fijar($sistema);

            return $sistema;
        });
    }

    /**
     * Configure default behaviors for production-ready applications.
     */
    protected function configureDefaults(): void
    {
        Date::use(CarbonImmutable::class);

        // Detrás de un proxy (NGINX atiende el HTTPS y le pasa el pedido a Apache por HTTP) Laravel cree que la
        // conexión es HTTP y arma las redirecciones con http://, que el navegador bloquea desde una página segura.
        if (str_starts_with((string) config('app.url'), 'https://')) {
            URL::forceScheme('https');
        }

        DB::prohibitDestructiveCommands(
            app()->isProduction(),
        );

        Password::defaults(fn (): ?Password => app()->isProduction()
            ? Password::min(12)
                ->mixedCase()
                ->letters()
                ->numbers()
                ->symbols()
                ->uncompromised()
            : null,
        );
    }
}
