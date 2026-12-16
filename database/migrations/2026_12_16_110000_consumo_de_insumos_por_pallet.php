<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Cuánto se usa de cada insumo por pallet de producto terminado, y qué producción generó cada consumo
 * automático: en los dos sistemas se descuenta al ingresar el producto terminado.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('insumo_producto', function (Blueprint $table) {
            // En la unidad del insumo (litros, bolsas, pallets...). Vacío: no se descuenta solo.
            $table->decimal('por_pallet', 12, 4)->nullable();
        });

        Schema::table('insumo_movimientos', function (Blueprint $table) {
            // Consumo automático: se borra con la producción que lo generó.
            $table->foreignId('stock_movimiento_id')->nullable()->after('tipo')->constrained('stock_movimientos')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('insumo_movimientos', function (Blueprint $table) {
            $table->dropConstrainedForeignId('stock_movimiento_id');
        });

        Schema::table('insumo_producto', function (Blueprint $table) {
            $table->dropColumn('por_pallet');
        });
    }
};
