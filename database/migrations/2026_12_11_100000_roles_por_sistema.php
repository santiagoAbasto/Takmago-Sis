<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Cada rol es de un sistema (Avícola o Recyclamen) y no se mezclan: en cada sistema se ven y se asignan solo los suyos.
 * `sistema` null: rol de todos los sistemas (el Administrador).
 *
 * Los roles que hoy tienen acceso en los dos sistemas se parten: el original queda en Avícola (donde trabajan sus
 * usuarios) y una copia "<nombre> Recyclamen" se lleva los permisos de Recyclamen. Los usuarios con depósito de
 * Recyclamen pasan a la copia.
 */
return new class extends Migration
{
    private const SISTEMAS = ['avicola', 'recyclamen'];

    public function up(): void
    {
        Schema::table('roles', function (Blueprint $table) {
            $table->string('sistema', 20)->nullable()->after('nombre');
        });

        foreach (DB::table('roles')->orderBy('id')->get() as $rol) {
            $permisos = json_decode($rol->permisos, true) ?: [];
            $con = array_values(array_filter(self::SISTEMAS, fn ($s) => in_array(true, array_map(fn ($n) => $n !== 'ninguno', $permisos[$s] ?? []), true)));
            $admin = ($permisos['usuarios'] ?? null) === 'editar' && ($permisos['roles'] ?? null) === 'editar';

            if ($admin) {
                continue;
            }

            if (count($con) < 2) {
                DB::table('roles')->where('id', $rol->id)->update(['sistema' => $con[0] ?? 'avicola']);

                continue;
            }

            $nombre = $rol->nombre.' Recyclamen';
            while (DB::table('roles')->where('nombre', $nombre)->exists()) {
                $nombre .= ' 2';
            }

            $copia = DB::table('roles')->insertGetId([
                'nombre' => $nombre,
                'sistema' => 'recyclamen',
                'permisos' => json_encode([...$permisos, 'avicola' => array_map(fn () => 'ninguno', $permisos['avicola'] ?? [])]),
                'es_chofer' => $rol->es_chofer,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            DB::table('roles')->where('id', $rol->id)->update([
                'sistema' => 'avicola',
                'permisos' => json_encode([...$permisos, 'recyclamen' => array_map(fn () => 'ninguno', $permisos['recyclamen'] ?? [])]),
            ]);
            DB::table('users')->where('role_id', $rol->id)
                ->whereIn('deposito_id', DB::table('depositos')->where('sistema', 'recyclamen')->select('id'))
                ->update(['role_id' => $copia]);
        }
    }

    /** Solo saca la columna: los roles partidos quedan partidos (con acceso a un sistema cada uno). */
    public function down(): void
    {
        Schema::table('roles', function (Blueprint $table) {
            $table->dropColumn('sistema');
        });
    }
};
