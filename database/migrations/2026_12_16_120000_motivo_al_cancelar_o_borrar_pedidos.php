<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Cancelar o eliminar un pedido pide siempre un motivo y queda registrado quién lo hizo y cuándo.
 * Eliminar es lógico: el pedido sale de las listas pero sigue en la base, con su historial.
 * La hoja de ruta suma el estado «cancelada» (columna de texto: no cambia el esquema).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pedidos', function (Blueprint $table) {
            $table->softDeletes();
        });

        Schema::create('pedido_historial', function (Blueprint $table) {
            $table->id();
            $table->foreignId('pedido_id')->constrained('pedidos')->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('accion'); // cancelado | eliminado
            $table->string('motivo', 500);
            $table->timestamp('created_at')->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pedido_historial');

        Schema::table('pedidos', function (Blueprint $table) {
            $table->dropSoftDeletes();
        });
    }
};
