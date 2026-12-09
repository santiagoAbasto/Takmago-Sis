<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('roles', function (Blueprint $table) {
            $table->id();
            $table->string('nombre')->unique();
            // { seccion: 'editar' | 'ver' | 'ninguno' }
            $table->json('permisos');
            // Sus usuarios aparecen como choferes y solo ven sus propias entregas.
            $table->boolean('es_chofer')->default(false);
            $table->timestamps();
        });

        Schema::create('depositos', function (Blueprint $table) {
            $table->id();
            $table->string('nombre')->unique();
            $table->string('tipo'); // productivo | venta | deposito
            $table->string('direccion')->nullable();
            $table->string('localidad')->nullable();
            $table->decimal('lat', 10, 7)->nullable();
            $table->decimal('lng', 10, 7)->nullable();
            $table->boolean('activo')->default(true);
            $table->timestamps();
        });

        Schema::table('users', function (Blueprint $table) {
            $table->foreignId('role_id')->nullable()->after('password')->constrained('roles')->nullOnDelete();
            // null = todos los depósitos
            $table->foreignId('deposito_id')->nullable()->after('role_id')->constrained('depositos')->nullOnDelete();
            $table->string('turno')->nullable()->after('deposito_id'); // manana | tarde
            $table->boolean('activo')->default(true)->after('turno');
            $table->timestamp('ultimo_acceso_at')->nullable()->after('activo');
        });

        Schema::create('productos', function (Blueprint $table) {
            $table->id();
            $table->string('codigo', 10)->unique();
            $table->string('nombre');
            $table->string('descripcion')->nullable();
            $table->string('categoria'); // blanco | color | estuche | descarte
            // null = el producto no se arma en pallets / cajones con maples
            $table->unsignedSmallInteger('cajones_por_pallet')->nullable();
            $table->unsignedSmallInteger('maples_por_cajon')->nullable();
            $table->unsignedSmallInteger('orden')->default(0);
            $table->boolean('activo')->default(true);
            $table->timestamps();
        });

        Schema::create('clientes', function (Blueprint $table) {
            $table->id();
            $table->string('nombre');
            $table->string('tipo')->nullable();
            $table->string('direccion')->nullable();
            $table->string('localidad')->nullable();
            $table->string('provincia')->nullable();
            $table->time('horario_desde')->nullable();
            $table->time('horario_hasta')->nullable();
            $table->decimal('lat', 10, 7)->nullable();
            $table->decimal('lng', 10, 7)->nullable();
            $table->boolean('activo')->default(true);
            $table->timestamps();
        });

        Schema::create('hojas_ruta', function (Blueprint $table) {
            $table->id();
            $table->date('fecha');
            $table->foreignId('deposito_id')->constrained('depositos'); // salida y regreso
            $table->foreignId('chofer_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('camion')->nullable();
            $table->string('estado')->default('armada'); // armada | despachada
            $table->foreignId('created_by')->constrained('users');
            $table->timestamps();
        });

        Schema::create('pedidos', function (Blueprint $table) {
            $table->id();
            $table->dateTime('fecha');
            $table->date('fecha_entrega');
            $table->foreignId('cliente_id')->constrained('clientes');
            $table->foreignId('vendedor_id')->constrained('users');
            $table->foreignId('chofer_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('camion')->nullable();
            $table->string('estado')->default('pendiente');
            $table->string('lugar_entrega')->nullable();
            $table->text('observaciones')->nullable();
            $table->foreignId('hoja_ruta_id')->nullable()->constrained('hojas_ruta')->nullOnDelete();
            $table->unsignedSmallInteger('orden_ruta')->nullable();
            $table->foreignId('created_by')->constrained('users');
            $table->timestamps();
            $table->index(['estado', 'fecha_entrega']);
        });

        Schema::create('pedido_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('pedido_id')->constrained('pedidos')->cascadeOnDelete();
            $table->foreignId('producto_id')->constrained('productos');
            $table->foreignId('deposito_id')->constrained('depositos');
            $table->unsignedInteger('cajones');
            $table->date('vencimiento')->nullable();
            $table->timestamps();
        });

        // Libro de stock de producto terminado: cada fila es una entrada (+) o salida (-) en cajones.
        Schema::create('stock_movimientos', function (Blueprint $table) {
            $table->id();
            $table->foreignId('producto_id')->constrained('productos');
            $table->foreignId('deposito_id')->constrained('depositos');
            $table->date('fecha_produccion'); // lote
            $table->integer('cajones');
            $table->string('tipo'); // produccion | pedido | ajuste
            $table->string('turno')->nullable();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('pedido_id')->nullable()->constrained('pedidos')->cascadeOnDelete();
            $table->timestamps();
            $table->index(['producto_id', 'deposito_id', 'fecha_produccion']);
            $table->index(['tipo', 'created_at']);
        });

        Schema::create('insumos', function (Blueprint $table) {
            $table->id();
            $table->string('codigo', 10)->unique();
            $table->string('nombre');
            $table->string('descripcion')->nullable();
            $table->string('categoria');
            $table->string('unidad'); // pallets | unidades | paquetes | cajas
            $table->boolean('activo')->default(true);
            $table->timestamps();
        });

        Schema::create('insumo_movimientos', function (Blueprint $table) {
            $table->id();
            $table->foreignId('insumo_id')->constrained('insumos')->cascadeOnDelete();
            $table->foreignId('deposito_id')->constrained('depositos');
            $table->decimal('cantidad', 12, 2);
            $table->string('tipo'); // ingreso | consumo | ajuste
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['insumo_id', 'deposito_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('insumo_movimientos');
        Schema::dropIfExists('insumos');
        Schema::dropIfExists('stock_movimientos');
        Schema::dropIfExists('pedido_items');
        Schema::dropIfExists('pedidos');
        Schema::dropIfExists('hojas_ruta');
        Schema::dropIfExists('clientes');
        Schema::dropIfExists('productos');
        Schema::table('users', function (Blueprint $table) {
            $table->dropConstrainedForeignId('role_id');
            $table->dropConstrainedForeignId('deposito_id');
            $table->dropColumn(['turno', 'activo', 'ultimo_acceso_at']);
        });
        Schema::dropIfExists('depositos');
        Schema::dropIfExists('roles');
    }
};
