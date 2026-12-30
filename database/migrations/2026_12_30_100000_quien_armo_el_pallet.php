<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Quién armó el pallet, para la etiqueta (reunión del 23/12): trabajan de a dos y no siempre es quien lo carga en el sistema. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('stock_movimientos', fn (Blueprint $table) => $table->string('armado_por', 60)->nullable()->after('turno'));
    }

    public function down(): void
    {
        Schema::table('stock_movimientos', fn (Blueprint $table) => $table->dropColumn('armado_por'));
    }
};
