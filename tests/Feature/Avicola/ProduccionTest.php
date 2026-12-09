<?php

namespace Tests\Feature\Avicola;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProduccionTest extends TestCase
{
    use CreaAvicola, RefreshDatabase;

    public function test_pallets_y_cajones_se_suman_en_cajones(): void
    {
        $this->crearBase();

        $this->actingAs($this->admin())->post(route('sistema.produccion.store'), [
            'producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id, 'turno' => 'tarde', 'pallets' => 2, 'cajones' => 8,
        ])->assertSessionHasNoErrors();

        $this->assertDatabaseHas('stock_movimientos', ['tipo' => 'produccion', 'cajones' => 56, 'turno' => 'tarde']);
    }

    public function test_no_se_registra_produccion_vacia(): void
    {
        $this->crearBase();

        $this->actingAs($this->admin())->post(route('sistema.produccion.store'), [
            'producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id, 'turno' => 'manana', 'pallets' => 0, 'cajones' => 0,
        ])->assertSessionHasErrors('cajones');
    }
}
