<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Consumo por pallet de Recyclamen que pasó Franco el 16/12 (R13 y R17 igual; los naturales, igual sin tinta),
 * cargado sobre los insumos que ya existen: cada insumo se busca por su código y cada producto por color y medida,
 * y lo que no está se saltea. Las bolsas grandes (las chicas son reserva) pasan a contarse por unidad, pero
 * quedan con el descuento apagado: su stock está en bultos y hay que cargarlo en unidades antes de encenderlo.
 */
return new class extends Migration
{
    public function up(): void
    {
        $ids = fn (array $donde) => DB::table('productos')->where('sistema', 'recyclamen')->where($donde)->pluck('id')->all();
        $todos = $ids([]);

        // Sin productos (base nueva) no hay nada que completar: el seed carga lo mismo.
        if (! $todos) {
            return;
        }

        if (! DB::table('insumos')->where('sistema', 'recyclamen')->where('codigo', 'ANT')->exists()) {
            DB::table('insumos')->insert([
                'sistema' => 'recyclamen', 'codigo' => 'ANT', 'nombre' => 'Antiespumante', 'descripcion' => 'Antiespumante',
                'categoria' => 'Químicos', 'unidad' => 'litros', 'activo' => true, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }

        $consumos = [
            ['VIO', $ids(['categoria' => 'violeta']), 4.2],
            ['ROJ', $ids(['categoria' => 'rosa']), 4.2],
            ['VER', $ids(['categoria' => 'verde']), 6.8],
            ['AKD', $todos, 1.4],
            ['ANT', $todos, 1.4],
            ['PAL', $todos, 1],
            ['CAR', $todos, 350],
            ['B17G', $ids(['medida' => 'R17']), 28],
            ['B13G', $ids(['medida' => 'R13']), 28],
        ];

        foreach ($consumos as [$codigo, $productos, $porPallet]) {
            $insumo = DB::table('insumos')->where('sistema', 'recyclamen')->where('codigo', $codigo)->value('id');
            if (! $insumo) {
                continue;
            }

            $bolsa = in_array($codigo, ['B17G', 'B13G'], true);
            DB::table('insumos')->where('id', $insumo)->update($bolsa ? ['unidad' => 'unidades'] : ['descuento_automatico' => true]);

            foreach ($productos as $producto) {
                DB::table('insumo_producto')->updateOrInsert(['insumo_id' => $insumo, 'producto_id' => $producto], ['por_pallet' => $porPallet]);
            }
        }
    }

    public function down(): void
    {
        // Son datos de configuración: se corrigen desde Configuración → Insumos.
    }
};
