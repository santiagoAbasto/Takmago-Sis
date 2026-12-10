<?php

namespace App\Http\Controllers\Sistema;

use App\Http\Controllers\Controller;
use App\Support\InicioSistema;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

/**
 * /{sistema}: entra por la primera pantalla que el usuario tiene habilitada (ver InicioSistema).
 * Es el destino de las tarjetas de /sistemas y del logo del menú, así nadie cae en una sección sin permiso.
 */
class InicioController extends Controller
{
    public function __invoke(Request $request): RedirectResponse
    {
        $destino = InicioSistema::destino($request->user(), $this->sistema());

        abort_if($destino === null, 403, 'No tenés ninguna sección habilitada en este sistema.');

        return to_route($destino);
    }
}
