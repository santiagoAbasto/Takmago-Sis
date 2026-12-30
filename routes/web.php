<?php

use App\Enums\Sistema as SistemaEnum;
use App\Http\Controllers\Sistema;
use App\Http\Controllers\Sistema\Config;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;

Route::redirect('/', '/sistemas')->name('home');

Route::middleware('auth')->group(function () {
    // Quien trabaja en un solo sistema entra directo a él; el resto elige.
    Route::get('sistemas', function (Request $request) {
        $propios = array_values(array_filter(SistemaEnum::cases(), fn (SistemaEnum $s) => $request->user()->accedeA($s)));

        return count($propios) === 1 ? to_route('sistema.inicio', $propios[0]) : Inertia::render('sistemas');
    })->name('sistemas');

    // Avícola, Recyclamen...: las mismas pantallas para cada sistema. El {sistema} de la URL decide qué datos se ven
    // (ver AppServiceProvider) y el middleware lo saca de los parámetros de los controladores.
    Route::prefix('{sistema}')->whereIn('sistema', array_column(SistemaEnum::cases(), 'value'))
        ->middleware('sistema')->name('sistema.')->group(function () {
            Route::get('/', Sistema\InicioController::class)->name('inicio');

            Route::get('dashboard', Sistema\DashboardController::class)->middleware('permiso:dashboard')->name('dashboard');

            Route::middleware('permiso:pedidos')->group(function () {
                Route::resource('pedidos', Sistema\PedidoController::class)->except('show');
                Route::patch('pedidos/{pedido}/chofer', [Sistema\PedidoController::class, 'chofer'])->name('pedidos.chofer');
            });

            Route::middleware('permiso:hoja_ruta')->group(function () {
                Route::get('hoja-ruta', [Sistema\HojaRutaController::class, 'index'])->name('hoja-ruta.index');
                Route::post('hoja-ruta', [Sistema\HojaRutaController::class, 'store'])->name('hoja-ruta.store');
                Route::get('hoja-ruta/{hojaRuta}', [Sistema\HojaRutaController::class, 'show'])->name('hoja-ruta.show');
                Route::put('hoja-ruta/{hojaRuta}', [Sistema\HojaRutaController::class, 'update'])->name('hoja-ruta.update');
                Route::post('hoja-ruta/{hojaRuta}/recalcular', [Sistema\HojaRutaController::class, 'recalcular'])->name('hoja-ruta.recalcular');
                Route::post('hoja-ruta/{hojaRuta}/despachar', [Sistema\HojaRutaController::class, 'despachar'])->name('hoja-ruta.despachar');
                Route::post('hoja-ruta/{hojaRuta}/cancelar', [Sistema\HojaRutaController::class, 'cancelar'])->name('hoja-ruta.cancelar');
                Route::patch('hoja-ruta/pedidos/{pedido}/estado', [Sistema\HojaRutaController::class, 'estado'])->name('hoja-ruta.estado');
            });

            Route::middleware('permiso:produccion')->group(function () {
                Route::get('produccion', [Sistema\ProduccionController::class, 'create'])->name('produccion.create');
                Route::post('produccion', [Sistema\ProduccionController::class, 'store'])->name('produccion.store');
                Route::get('produccion/historial', [Sistema\ProduccionController::class, 'index'])->name('produccion.index');
                Route::get('produccion/historial/exportar', [Sistema\ProduccionController::class, 'export'])->name('produccion.export');
                Route::get('produccion/{movimiento}/etiquetas', [Sistema\ProduccionController::class, 'etiquetas'])->name('produccion.etiquetas');
                Route::put('produccion/{movimiento}', [Sistema\ProduccionController::class, 'update'])->name('produccion.update');
                Route::delete('produccion/{movimiento}', [Sistema\ProduccionController::class, 'destroy'])->name('produccion.destroy');
            });

            Route::middleware('permiso:ingreso_insumos')->group(function () {
                Route::get('ingreso-insumos', [Sistema\IngresoInsumoController::class, 'create'])->name('ingreso-insumos.create');
                Route::post('ingreso-insumos', [Sistema\IngresoInsumoController::class, 'store'])->name('ingreso-insumos.store');
                Route::get('ingreso-insumos/historial', [Sistema\IngresoInsumoController::class, 'index'])->name('ingreso-insumos.index');
            });

            Route::middleware('permiso:stock')->group(function () {
                Route::get('stock', [Sistema\StockController::class, 'index'])->name('stock.index');
                Route::get('stock/insumos', [Sistema\StockController::class, 'insumos'])->name('stock.insumos');
            });

            Route::middleware('permiso:escaneo')->group(function () {
                Route::get('escanear', [Sistema\EscaneoController::class, 'index'])->name('escaneo.index');
                Route::post('escanear/pedido', [Sistema\EscaneoController::class, 'pedidoStore'])->name('escaneo.pedido');
                Route::post('escanear/stock', [Sistema\EscaneoController::class, 'stockStore'])->middleware('permiso:ajustes')->name('escaneo.stock');
                Route::delete('escanear/{salida}', [Sistema\EscaneoController::class, 'destroy'])->name('escaneo.destroy');
            });

            // Corregir el stock a mano pide un permiso aparte del de verlo.
            Route::middleware('permiso:ajustes')->group(function () {
                Route::get('ajustes', [Sistema\AjusteController::class, 'index'])->name('ajustes.index');
                Route::get('ajustes/exportar', [Sistema\AjusteController::class, 'export'])->name('ajustes.export');
                Route::put('stock/ajuste', [Sistema\StockController::class, 'ajustar'])->name('stock.ajustar');
                Route::put('stock/insumos/ajuste', [Sistema\StockController::class, 'ajustarInsumo'])->name('stock.insumos.ajustar');
            });

            Route::middleware('permiso:reporte')->group(function () {
                Route::get('reporte', [Sistema\ReporteController::class, 'index'])->name('reporte.index');
                Route::get('reporte/exportar', [Sistema\ReporteController::class, 'export'])->name('reporte.export');
            });

            Route::prefix('configuracion')->name('config.')->group(function () {
                Route::get('/', Config\ConfiguracionController::class)->name('index');

                // La configura quien edita los productos.
                Route::middleware('permiso:productos')->group(function () {
                    Route::get('etiqueta', [Config\EtiquetaController::class, 'edit'])->name('etiqueta.edit');
                    Route::put('etiqueta', [Config\EtiquetaController::class, 'update'])->name('etiqueta.update');
                    Route::get('etiqueta/muestra', [Config\EtiquetaController::class, 'muestra'])->name('etiqueta.muestra');
                });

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
