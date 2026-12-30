<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Reunión del 30/12: la etiqueta se configura por sistema (qué se imprime, qué lleva el QR y qué la barra) y los pallets
 * se escanean al armar el pedido o al sacarlos del stock general.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('etiqueta_configs', function (Blueprint $table) {
            $table->id();
            $table->string('sistema', 20)->unique();
            $table->json('datos');
            $table->timestamps();
        });

        // De cuánto era el pallet cuando se armó: si después cambia la medida del producto, sus etiquetas siguen valiendo.
        Schema::table('stock_movimientos', fn (Blueprint $table) => $table->unsignedInteger('por_pallet')->nullable()->after('cajones'));

        Schema::create('pallet_salidas', function (Blueprint $table) {
            $table->id();
            $table->string('sistema', 20)->default('avicola')->index();
            $table->foreignId('stock_movimiento_id')->constrained('stock_movimientos')->restrictOnDelete();
            $table->unsignedInteger('orden');
            $table->unsignedInteger('cajones');
            $table->unsignedInteger('agregados')->default(0);
            $table->foreignId('pedido_id')->nullable()->constrained('pedidos')->restrictOnDelete();
            $table->foreignId('ajuste_id')->nullable()->constrained('stock_movimientos')->restrictOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['stock_movimiento_id', 'orden']);
        });

        // «Escanear pallets» arranca así y se cambia en Configuración → Roles: suma pallets a un pedido quien ve los
        // pedidos y edita pedidos o stock (Jefe de depósito); los demás que ven stock o pedidos solo consultan.
        foreach (DB::table('roles')->get() as $rol) {
            $permisos = json_decode($rol->permisos, true) ?: [];

            foreach (['avicola', 'recyclamen'] as $sistema) {
                $pedidos = $permisos[$sistema]['pedidos'] ?? 'ninguno';
                $stock = $permisos[$sistema]['stock'] ?? 'ninguno';
                $permisos[$sistema]['escaneo'] ??= match (true) {
                    $pedidos === 'ninguno' && $stock === 'ninguno' => 'ninguno',
                    $pedidos === 'editar' || ($pedidos === 'ver' && $stock === 'editar') => 'editar',
                    default => 'ver',
                };
            }

            DB::table('roles')->where('id', $rol->id)->update(['permisos' => json_encode($permisos)]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('pallet_salidas');
        Schema::table('stock_movimientos', fn (Blueprint $table) => $table->dropColumn('por_pallet'));
        Schema::dropIfExists('etiqueta_configs');
    }
};
