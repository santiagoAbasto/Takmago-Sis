<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * El historial no se pierde por borrar un registro de configuración: un insumo, usuario o depósito
 * que ya tiene movimientos no se puede borrar (la app lo da de baja). Antes, borrar un insumo borraba
 * sus movimientos en cascada y borrar un usuario o un depósito dejaba los registros sin autor o
 * a un usuario de un solo depósito con acceso a todos.
 */
return new class extends Migration
{
    /** @var array<int, array{0: string, 1: string, 2: string}> tabla, columna, tabla referenciada */
    private const RESTRINGIR = [
        ['insumo_movimientos', 'insumo_id', 'insumos'],
        ['insumo_movimientos', 'user_id', 'users'],
        ['stock_movimientos', 'user_id', 'users'],
        ['pedidos', 'chofer_id', 'users'],
        ['hojas_ruta', 'chofer_id', 'users'],
        ['users', 'deposito_id', 'depositos'],
    ];

    public function up(): void
    {
        foreach (self::RESTRINGIR as [$tabla, $columna, $referencia]) {
            Schema::table($tabla, function (Blueprint $table) use ($columna, $referencia) {
                $table->dropForeign([$columna]);
                $table->foreign($columna)->references('id')->on($referencia)->restrictOnDelete();
            });
        }

        Schema::table('hojas_ruta', fn (Blueprint $table) => $table->index('fecha'));
        Schema::table('pedidos', fn (Blueprint $table) => $table->index('fecha'));
    }

    public function down(): void
    {
        Schema::table('pedidos', fn (Blueprint $table) => $table->dropIndex(['fecha']));
        Schema::table('hojas_ruta', fn (Blueprint $table) => $table->dropIndex(['fecha']));

        foreach (self::RESTRINGIR as [$tabla, $columna, $referencia]) {
            Schema::table($tabla, function (Blueprint $table) use ($tabla, $columna, $referencia) {
                $table->dropForeign([$columna]);
                $foreign = $table->foreign($columna)->references('id')->on($referencia);
                $tabla === 'insumo_movimientos' && $columna === 'insumo_id' ? $foreign->cascadeOnDelete() : $foreign->nullOnDelete();
            });
        }
    }
};
