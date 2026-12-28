<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Los ajustes manuales de stock pasan a tener permiso propio, de rango alto (reunión del 23/12). De los roles que hoy
 * editan stock, siguen ajustando los que además entran a Usuarios (Administrador, Encargado); los demás (Jefe de
 * depósito) pasan a ver el listado. Se cambia en Configuración → Roles.
 *
 * Las bolsas grandes pasaron de pallets a unidades el 18/12 y su mínimo quedó en 1, que ahora es una sola bolsa:
 * se lleva a lo que trae más o menos un pallet de bolsas. Provisorio hasta que den el número real.
 */
return new class extends Migration
{
    public function up(): void
    {
        foreach (DB::table('roles')->get() as $rol) {
            $permisos = json_decode($rol->permisos, true) ?: [];

            foreach (['avicola', 'recyclamen'] as $sistema) {
                $permisos[$sistema]['ajustes'] ??= match (true) {
                    ($permisos[$sistema]['stock'] ?? 'ninguno') !== 'editar' => 'ninguno',
                    ($permisos['usuarios'] ?? 'ninguno') !== 'ninguno' => 'editar',
                    default => 'ver',
                };
            }

            DB::table('roles')->where('id', $rol->id)->update(['permisos' => json_encode($permisos)]);
        }

        foreach (['B17G' => 12000, 'B13G' => 9000] as $codigo => $minimo) {
            DB::table('insumos')->where('sistema', 'recyclamen')->where('codigo', $codigo)
                ->where('unidad', 'unidades')->where('stock_minimo', '<=', 1)->update(['stock_minimo' => $minimo]);
        }
    }

    public function down(): void
    {
        // Sin la sección en el código, el permiso guardado no se usa; el mínimo se corrige en Configuración → Insumos.
    }
};
