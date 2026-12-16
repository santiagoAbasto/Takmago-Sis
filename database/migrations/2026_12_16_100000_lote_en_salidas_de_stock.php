<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Una salida de stock puede decir de qué lote sale (fecha de producción): el pedido elige el vencimiento.
 * Sin lote, la salida consume primero los lotes más viejos, como hasta ahora.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('stock_movimientos', function (Blueprint $table) {
            $table->date('lote')->nullable()->after('fecha_produccion');
        });
    }

    public function down(): void
    {
        Schema::table('stock_movimientos', function (Blueprint $table) {
            $table->dropColumn('lote');
        });
    }
};
