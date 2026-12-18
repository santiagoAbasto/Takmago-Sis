<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Stock PROVISORIO (inventado) de cartón y antiespumante de Recyclamen, que no tenían nada cargado: así el descuento
 * automático no los deja en negativo durante la prueba. Antes de salir en serio hay que pedir el conteo real.
 * Solo se carga si el insumo nunca tuvo ingresos ni ajustes, para no pisar un stock real.
 */
return new class extends Migration
{
    public function up(): void
    {
        $deposito = DB::table('depositos')->where('sistema', 'recyclamen')->orderBy('id')->value('id');

        foreach (['CAR' => 20000, 'ANT' => 200] as $codigo => $provisorio) {
            $insumo = DB::table('insumos')->where('sistema', 'recyclamen')->where('codigo', $codigo)->value('id');
            $movimientos = DB::table('insumo_movimientos')->where('insumo_id', $insumo);
            if (! $insumo || ! $deposito || (clone $movimientos)->whereIn('tipo', ['ingreso', 'ajuste'])->exists()) {
                continue;
            }

            // El ajuste descuenta lo que ya se consumió solo, para que el saldo quede en el número provisorio.
            DB::table('insumo_movimientos')->insert([
                'sistema' => 'recyclamen', 'insumo_id' => $insumo, 'deposito_id' => $deposito,
                'cantidad' => $provisorio - (float) $movimientos->sum('cantidad'),
                'tipo' => 'ajuste', 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
    }

    public function down(): void
    {
        // Son datos de stock: se corrigen desde la pantalla de insumos.
    }
};
