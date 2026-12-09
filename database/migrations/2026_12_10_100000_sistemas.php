<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Takmago pasa a tener varios sistemas (Avícola, Recyclamen) sobre las mismas tablas: cada registro sabe de cuál es.
 * Lo que ya existía es del sistema avícola. Usuarios y roles son comunes; los permisos de cada rol se separan por sistema.
 */
return new class extends Migration
{
    private const TABLAS = ['productos', 'clientes', 'depositos', 'insumos', 'pedidos', 'pedido_items', 'hojas_ruta', 'stock_movimientos', 'insumo_movimientos'];

    /** Permisos que valen para todos los sistemas. */
    private const GLOBALES = ['usuarios', 'roles'];

    public function up(): void
    {
        foreach (self::TABLAS as $tabla) {
            Schema::table($tabla, function (Blueprint $table) {
                $table->string('sistema', 20)->default('avicola')->after('id')->index();
            });
        }

        // Los códigos y nombres se repiten entre sistemas (un "Cinta" en cada uno), no dentro de uno.
        Schema::table('productos', function (Blueprint $table) {
            $table->dropUnique(['codigo']);
            $table->unique(['sistema', 'codigo']);
            // Medida del maple (R17, R13): la muestra el chip y agrupa productos en Recyclamen.
            $table->string('medida', 10)->nullable()->after('categoria');
        });
        Schema::table('insumos', function (Blueprint $table) {
            $table->dropUnique(['codigo']);
            $table->unique(['sistema', 'codigo']);
            // Debajo de este saldo el dashboard avisa que queda poco.
            $table->decimal('stock_minimo', 12, 2)->nullable()->after('unidad');
        });
        Schema::table('depositos', function (Blueprint $table) {
            $table->dropUnique(['nombre']);
            $table->unique(['sistema', 'nombre']);
        });

        // Producto terminado en el que se usa cada insumo (sin filas: se usa en todos).
        Schema::create('insumo_producto', function (Blueprint $table) {
            $table->foreignId('insumo_id')->constrained('insumos')->cascadeOnDelete();
            $table->foreignId('producto_id')->constrained('productos')->cascadeOnDelete();
            $table->primary(['insumo_id', 'producto_id']);
        });

        Schema::table('hojas_ruta', function (Blueprint $table) {
            // Recorrido por calles calculado por el motor de ruteo: geometría y tiempo de cada tramo.
            $table->json('ruta')->nullable()->after('estado');
            // Puntos por los que el recorrido tiene que pasar (arrastrando la línea en el mapa).
            $table->json('desvios')->nullable()->after('ruta');
        });

        foreach (DB::table('roles')->get(['id', 'permisos']) as $rol) {
            $plano = json_decode($rol->permisos, true) ?: [];
            $permisos = array_intersect_key($plano, array_flip(self::GLOBALES));
            $permisos['avicola'] = array_diff_key($plano, $permisos);
            DB::table('roles')->where('id', $rol->id)->update(['permisos' => json_encode($permisos)]);
        }
    }

    public function down(): void
    {
        foreach (DB::table('roles')->get(['id', 'permisos']) as $rol) {
            $permisos = json_decode($rol->permisos, true) ?: [];
            $plano = [...array_intersect_key($permisos, array_flip(self::GLOBALES)), ...($permisos['avicola'] ?? [])];
            DB::table('roles')->where('id', $rol->id)->update(['permisos' => json_encode($plano)]);
        }

        Schema::table('hojas_ruta', fn (Blueprint $table) => $table->dropColumn(['ruta', 'desvios']));
        Schema::dropIfExists('insumo_producto');

        // Lo de otros sistemas no entra en las tablas de un solo sistema.
        foreach (array_reverse(self::TABLAS) as $tabla) {
            DB::table($tabla)->where('sistema', '!=', 'avicola')->delete();
        }

        Schema::table('depositos', function (Blueprint $table) {
            $table->dropUnique(['sistema', 'nombre']);
            $table->unique('nombre');
        });
        Schema::table('insumos', function (Blueprint $table) {
            $table->dropUnique(['sistema', 'codigo']);
            $table->unique('codigo');
            $table->dropColumn('stock_minimo');
        });
        Schema::table('productos', function (Blueprint $table) {
            $table->dropUnique(['sistema', 'codigo']);
            $table->unique('codigo');
            $table->dropColumn('medida');
        });

        foreach (self::TABLAS as $tabla) {
            Schema::table($tabla, function (Blueprint $table) {
                $table->dropIndex(['sistema']);
                $table->dropColumn('sistema');
            });
        }
    }
};
