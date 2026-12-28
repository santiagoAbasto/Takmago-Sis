<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Reunión del 23/12: los productos también tienen un stock mínimo que avisa cuándo reponer, y cada ajuste manual
 * guarda por qué se hizo y cuánto había antes (de cuánto a cuánto). Los ajustes viejos quedan sin esos datos.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('productos', function (Blueprint $table) {
            // En bultos: cajones (Avícola) o paquetes (Recyclamen). null: no avisa.
            $table->unsignedInteger('stock_minimo')->nullable()->after('maples_por_cajon');
        });
        Schema::table('stock_movimientos', function (Blueprint $table) {
            $table->integer('saldo_anterior')->nullable()->after('cajones');
            $table->string('motivo', 500)->nullable()->after('tipo');
        });
        Schema::table('insumo_movimientos', function (Blueprint $table) {
            $table->decimal('saldo_anterior', 12, 2)->nullable()->after('cantidad');
            $table->string('motivo', 500)->nullable()->after('tipo');
        });
    }

    public function down(): void
    {
        Schema::table('productos', fn (Blueprint $table) => $table->dropColumn('stock_minimo'));
        Schema::table('stock_movimientos', fn (Blueprint $table) => $table->dropColumn(['saldo_anterior', 'motivo']));
        Schema::table('insumo_movimientos', fn (Blueprint $table) => $table->dropColumn(['saldo_anterior', 'motivo']));
    }
};
