<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Bolsas de Recyclamen en unidades (Franco, 18/12): cada bulto trae 300 o 500 bolsas y cada pallet distintos
 * bultos, así que solo sirve contarlas una por una. Stock contado ese día de las grandes (las chicas son reserva):
 * R17 42.000 y R13 54.600. Un ajuste lleva el saldo a ese número, se cargan 28 bolsas por pallet de maples
 * (una por paquete) y se enciende el descuento automático.
 */
return new class extends Migration
{
    public function up(): void
    {
        // Recyclamen tiene un solo depósito: ahí está todo el stock de insumos.
        $deposito = DB::table('depositos')->where('sistema', 'recyclamen')->orderBy('id')->value('id');

        foreach (['B17G' => ['R17', 42000], 'B13G' => ['R13', 54600]] as $codigo => [$medida, $contadas]) {
            $insumo = DB::table('insumos')->where('sistema', 'recyclamen')->where('codigo', $codigo)->value('id');
            if (! $insumo || ! $deposito) {
                continue;
            }

            $diferencia = $contadas - (float) DB::table('insumo_movimientos')->where('insumo_id', $insumo)->sum('cantidad');
            if (abs($diferencia) >= 0.01) {
                DB::table('insumo_movimientos')->insert([
                    'sistema' => 'recyclamen', 'insumo_id' => $insumo, 'deposito_id' => $deposito, 'cantidad' => $diferencia,
                    'tipo' => 'ajuste', 'created_at' => now(), 'updated_at' => now(),
                ]);
            }

            DB::table('insumos')->where('id', $insumo)->update(['unidad' => 'unidades', 'descuento_automatico' => true]);

            foreach (DB::table('productos')->where('sistema', 'recyclamen')->where('medida', $medida)->pluck('id') as $producto) {
                DB::table('insumo_producto')->updateOrInsert(['insumo_id' => $insumo, 'producto_id' => $producto], ['por_pallet' => 28]);
            }
        }
    }

    public function down(): void
    {
        // Son datos de stock y configuración: se corrigen desde la pantalla de insumos.
    }
};
