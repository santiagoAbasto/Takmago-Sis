<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Consumo automático de insumos (opcional): cuánto de cada insumo lleva un cajón (Avícola) o un paquete (Recyclamen)
 * de cada producto. Con el insumo marcado para descontarse solo, Recyclamen lo descuenta al cargar la producción y
 * Avícola al cargar el pedido. Cada consumo queda atado a su origen: si el pedido o la producción se borran, se va.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('insumos', function (Blueprint $table) {
            $table->boolean('descuento_automatico')->default(false)->after('stock_minimo');
        });

        Schema::create('insumo_consumos', function (Blueprint $table) {
            $table->foreignId('insumo_id')->constrained('insumos')->cascadeOnDelete();
            $table->foreignId('producto_id')->constrained('productos')->cascadeOnDelete();
            $table->decimal('cantidad', 12, 4);
            $table->primary(['insumo_id', 'producto_id']);
        });

        Schema::table('insumo_movimientos', function (Blueprint $table) {
            $table->foreignId('pedido_id')->nullable()->after('user_id')->constrained('pedidos')->cascadeOnDelete();
            $table->foreignId('stock_movimiento_id')->nullable()->after('pedido_id')->constrained('stock_movimientos')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('insumo_movimientos', function (Blueprint $table) {
            $table->dropConstrainedForeignId('stock_movimiento_id');
            $table->dropConstrainedForeignId('pedido_id');
        });
        Schema::dropIfExists('insumo_consumos');
        Schema::table('insumos', function (Blueprint $table) {
            $table->dropColumn('descuento_automatico');
        });
    }
};
