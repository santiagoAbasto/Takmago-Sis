<?php

namespace App\Http\Controllers\Sistema\Config;

use App\Http\Controllers\Controller;
use App\Models\Cliente;
use App\Models\Deposito;
use App\Models\Insumo;
use App\Models\Producto;
use App\Models\Role;
use App\Models\User;
use Inertia\Inertia;
use Inertia\Response;

class ConfiguracionController extends Controller
{
    public function __invoke(): Response
    {
        return Inertia::render('sistema/config/index', [
            'resumen' => [
                'usuarios' => ['total' => User::count(), 'activos' => User::where('activo', true)->count()],
                'roles' => ['total' => Role::count(), 'secciones' => count($this->sistema()->secciones())],
                'productos' => ['total' => Producto::count(), 'categorias' => Producto::distinct()->count('categoria'), 'medidas' => Producto::whereNotNull('medida')->distinct()->count('medida')],
                'clientes' => ['total' => Cliente::count(), 'tipos' => Cliente::distinct()->count('tipo')],
                'depositos' => ['total' => Deposito::count(), 'productivos' => Deposito::where('tipo', 'productivo')->count()],
                'insumos' => ['total' => Insumo::count(), 'categorias' => Insumo::distinct()->count('categoria')],
            ],
        ]);
    }
}
