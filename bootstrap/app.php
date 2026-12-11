<?php

use App\Http\Middleware\EnsureActivo;
use App\Http\Middleware\EnsurePermiso;
use App\Http\Middleware\EnsureSistema;
use App\Http\Middleware\HandleInertiaRequests;
use App\Http\Middleware\HttpsDetrasDelProxy;
use App\Http\Middleware\SecurityHeaders;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Middleware\AddLinkHeadersForPreloadedAssets;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->prepend(HttpsDetrasDelProxy::class);

        $middleware->encryptCookies(except: ['sidebar_state']);

        $middleware->alias(['permiso' => EnsurePermiso::class, 'sistema' => EnsureSistema::class]);

        $middleware->web(append: [
            EnsureActivo::class,
            SecurityHeaders::class,
            HandleInertiaRequests::class,
            AddLinkHeadersForPreloadedAssets::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
