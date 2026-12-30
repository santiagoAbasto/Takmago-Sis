<?php

namespace App\Support;

use App\Enums\Sistema;
use App\Models\User;

/**
 * Con qué pantalla se entra a un sistema: la primera, en el orden del menú (Sistema::secciones), que el usuario
 * puede ver. Así cada rol cae en lo suyo en lugar de un dashboard que quizá no tiene habilitado.
 */
final class InicioSistema
{
    /**
     * Sección => ruta con la que se entra a esa sección. Las globales (Usuarios, Roles) se sirven igual desde
     * cualquier sistema; las demás son las pantallas propias del sistema.
     *
     * @var array<string, string>
     */
    private const DESTINOS = [
        'dashboard' => 'sistema.dashboard',
        'pedidos' => 'sistema.pedidos.index',
        'hoja_ruta' => 'sistema.hoja-ruta.index',
        'produccion' => 'sistema.produccion.create',
        'ingreso_insumos' => 'sistema.ingreso-insumos.create',
        'stock' => 'sistema.stock.index',
        'escaneo' => 'sistema.escaneo.index',
        'ajustes' => 'sistema.ajustes.index',
        'reporte' => 'sistema.reporte.index',
        'usuarios' => 'sistema.config.usuarios.index',
        'roles' => 'sistema.config.roles.index',
        'productos' => 'sistema.config.productos.index',
        'clientes' => 'sistema.config.clientes.index',
        'depositos' => 'sistema.config.depositos.index',
        'insumos' => 'sistema.config.insumos.index',
    ];

    /**
     * Nombre de la ruta de entrada para este usuario en este sistema, o null si no tiene ninguna sección.
     */
    public static function destino(User $user, Sistema $sistema): ?string
    {
        foreach (array_keys($sistema->secciones()) as $seccion) {
            if (isset(self::DESTINOS[$seccion]) && $user->role?->nivel($seccion, $sistema) !== 'ninguno') {
                return self::DESTINOS[$seccion];
            }
        }

        return null;
    }

    /**
     * Secciones con pantalla propia. Sirve para comprobar que ninguna sección nueva del menú quede sin entrada.
     *
     * @return list<string>
     */
    public static function secciones(): array
    {
        return array_keys(self::DESTINOS);
    }
}
