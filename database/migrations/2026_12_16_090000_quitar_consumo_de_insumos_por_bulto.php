<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * El consumo de insumos por cajón o paquete (15/12) se reemplaza por el consumo por pallet de la reunión del 16/12,
 * que se descuenta al cargar producto terminado en los dos sistemas. Se quita lo del modelo anterior antes de que
 * las migraciones siguientes vuelvan a crear el interruptor y el vínculo con la producción. Los consumos que ese
 * modelo había descontado solo se borran, así el stock de esos insumos vuelve a lo que se cargó a mano.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasColumn('insumo_movimientos', 'pedido_id')) {
            DB::table('insumo_movimientos')->whereNotNull('pedido_id')->orWhereNotNull('stock_movimiento_id')->delete();

            Schema::table('insumo_movimientos', function (Blueprint $table) {
                $table->dropConstrainedForeignId('stock_movimiento_id');
                $table->dropConstrainedForeignId('pedido_id');
            });
        }

        Schema::dropIfExists('insumo_consumos');

        if (Schema::hasColumn('insumos', 'descuento_automatico')) {
            Schema::table('insumos', function (Blueprint $table) {
                $table->dropColumn('descuento_automatico');
            });
        }
    }

    public function down(): void
    {
        // El modelo anterior no se restaura: el consumo por pallet lo reemplaza.
    }
};
