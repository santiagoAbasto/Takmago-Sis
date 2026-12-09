<?php

use App\Http\Controllers\Avicola;
use App\Http\Controllers\Avicola\Config;
use Illuminate\Support\Facades\Route;

Route::redirect('/', '/sistemas')->name('home');

Route::middleware('auth')->group(function () {
    Route::inertia('sistemas', 'sistemas')->name('sistemas');

    Route::prefix('avicola')->name('avicola.')->group(function () {
        Route::redirect('/', '/avicola/dashboard');

        Route::get('dashboard', Avicola\DashboardController::class)->middleware('permiso:dashboard')->name('dashboard');

        Route::middleware('permiso:pedidos')->group(function () {
            Route::resource('pedidos', Avicola\PedidoController::class)->except('show');
            Route::patch('pedidos/{pedido}/chofer', [Avicola\PedidoController::class, 'chofer'])->name('pedidos.chofer');
        });

        Route::middleware('permiso:hoja_ruta')->group(function () {
            Route::get('hoja-ruta', [Avicola\HojaRutaController::class, 'index'])->name('hoja-ruta.index');
            Route::post('hoja-ruta', [Avicola\HojaRutaController::class, 'store'])->name('hoja-ruta.store');
            Route::get('hoja-ruta/{hojaRuta}', [Avicola\HojaRutaController::class, 'show'])->name('hoja-ruta.show');
            Route::put('hoja-ruta/{hojaRuta}', [Avicola\HojaRutaController::class, 'update'])->name('hoja-ruta.update');
            Route::post('hoja-ruta/{hojaRuta}/despachar', [Avicola\HojaRutaController::class, 'despachar'])->name('hoja-ruta.despachar');
            Route::patch('hoja-ruta/pedidos/{pedido}/estado', [Avicola\HojaRutaController::class, 'estado'])->name('hoja-ruta.estado');
        });

        Route::middleware('permiso:produccion')->group(function () {
            Route::get('produccion', [Avicola\ProduccionController::class, 'create'])->name('produccion.create');
            Route::post('produccion', [Avicola\ProduccionController::class, 'store'])->name('produccion.store');
            Route::get('produccion/historial', [Avicola\ProduccionController::class, 'index'])->name('produccion.index');
            Route::get('produccion/historial/exportar', [Avicola\ProduccionController::class, 'export'])->name('produccion.export');
            Route::put('produccion/{movimiento}', [Avicola\ProduccionController::class, 'update'])->name('produccion.update');
            Route::delete('produccion/{movimiento}', [Avicola\ProduccionController::class, 'destroy'])->name('produccion.destroy');
        });

        Route::middleware('permiso:ingreso_insumos')->group(function () {
            Route::get('ingreso-insumos', [Avicola\IngresoInsumoController::class, 'create'])->name('ingreso-insumos.create');
            Route::post('ingreso-insumos', [Avicola\IngresoInsumoController::class, 'store'])->name('ingreso-insumos.store');
            Route::get('ingreso-insumos/historial', [Avicola\IngresoInsumoController::class, 'index'])->name('ingreso-insumos.index');
        });

        Route::middleware('permiso:stock')->group(function () {
            Route::get('stock', [Avicola\StockController::class, 'index'])->name('stock.index');
            Route::put('stock/ajuste', [Avicola\StockController::class, 'ajustar'])->name('stock.ajustar');
            Route::get('stock/insumos', [Avicola\StockController::class, 'insumos'])->name('stock.insumos');
            Route::put('stock/insumos/ajuste', [Avicola\StockController::class, 'ajustarInsumo'])->name('stock.insumos.ajustar');
        });

        Route::middleware('permiso:reporte')->group(function () {
            Route::get('reporte', [Avicola\ReporteController::class, 'index'])->name('reporte.index');
            Route::get('reporte/exportar', [Avicola\ReporteController::class, 'export'])->name('reporte.export');
        });

        Route::prefix('configuracion')->name('config.')->group(function () {
            Route::get('/', Config\ConfiguracionController::class)->name('index');

            foreach ([
                'usuarios' => [Config\UsuarioController::class, 'usuario'],
                'roles' => [Config\RolController::class, 'rol'],
                'productos' => [Config\ProductoController::class, 'producto'],
                'clientes' => [Config\ClienteController::class, 'cliente'],
                'depositos' => [Config\DepositoController::class, 'deposito'],
                'insumos' => [Config\InsumoController::class, 'insumo'],
            ] as $seccion => [$controller, $parametro]) {
                Route::resource($seccion, $controller)
                    ->only(['index', 'store', 'update', 'destroy'])
                    ->parameters([$seccion => $parametro])
                    ->middleware("permiso:{$seccion}");
            }
        });
    });
});

require __DIR__.'/settings.php';
