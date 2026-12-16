<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Corrige la migración de consumos de Recyclamen: en el Figma de Naty (datos reales) las bolsas se cuentan en
 * pallets (R17 grandes 3,5; R13 grandes 6), así que vuelven a pallets y sin consumo, para no mostrar 3,5 «unidades».
 * Para que descuenten solas falta saber cuántas bolsas trae un pallet de bolsas: el consumo es 28 ÷ ese número.
 * Solo deshace lo que puso esa migración (unidades y 28 por pallet).
 */
return new class extends Migration
{
    public function up(): void
    {
        $bolsas = DB::table('insumos')->where('sistema', 'recyclamen')->whereIn('codigo', ['B17G', 'B13G']);

        DB::table('insumo_producto')->whereIn('insumo_id', (clone $bolsas)->pluck('id'))->where('por_pallet', 28)->update(['por_pallet' => null]);
        (clone $bolsas)->where('unidad', 'unidades')->update(['unidad' => 'pallets']);
    }

    public function down(): void
    {
        // Son datos de configuración: se corrigen desde Configuración → Insumos.
    }
};
