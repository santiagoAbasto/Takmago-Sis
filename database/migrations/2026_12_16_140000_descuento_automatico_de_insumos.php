<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * El consumo por pallet se descuenta solo al cargar producto terminado únicamente en los insumos que tengan
 * el descuento automático encendido (Bruno, 16/12). Arranca apagado: cada insumo se enciende a mano.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('insumos', function (Blueprint $table) {
            $table->boolean('descuento_automatico')->default(false)->after('activo');
        });
    }

    public function down(): void
    {
        Schema::table('insumos', function (Blueprint $table) {
            $table->dropColumn('descuento_automatico');
        });
    }
};
