<?php

namespace Tests\Feature\Avicola;

use App\Enums\Sistema;
use App\Models\Cliente;
use App\Models\Deposito;
use App\Models\Producto;
use App\Models\Role;
use App\Models\StockMovimiento;
use App\Models\User;
use App\Support\Stock;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\URL;

trait CreaAvicola
{
    protected Deposito $deposito;

    protected Producto $producto;

    protected Cliente $cliente;

    /** Laravel lo llama al armar cada test: route('sistema.*') apunta a /avicola/... */
    protected function setUpCreaAvicola(): void
    {
        URL::defaults(['sistema' => Sistema::Avicola->value]);
    }

    protected function crearBase(): void
    {
        $this->deposito = Deposito::create(['nombre' => 'Cyclamen', 'tipo' => 'productivo', 'lat' => -34.65, 'lng' => -59.43]);
        $this->producto = Producto::create(['codigo' => 'B1', 'nombre' => 'Blanco 1', 'categoria' => 'blanco', 'cajones_por_pallet' => 24, 'maples_por_cajon' => 12]);
        $this->cliente = Cliente::create(['nombre' => 'Coto', 'localidad' => 'Hurlingham', 'lat' => -34.58, 'lng' => -58.63]);
    }

    /**
     * Usuario con un rol que tiene estos permisos en Avícola (planos: { seccion: nivel }); el resto, sin acceso.
     *
     * @param  array<string, string>  $permisos
     */
    protected function usuario(array $permisos = [], bool $chofer = false): User
    {
        $rol = Role::create(['nombre' => 'Rol '.uniqid(), 'permisos' => Role::plano(Sistema::Avicola, $permisos), 'es_chofer' => $chofer]);

        return User::factory()->create(['role_id' => $rol->id]);
    }

    /** Puede todo en todos los sistemas. */
    protected function admin(): User
    {
        $rol = Role::create(['nombre' => 'Admin '.uniqid(), 'permisos' => Role::todo('editar')]);

        return User::factory()->create(['role_id' => $rol->id]);
    }

    protected function producir(int $cajones, string $fecha): void
    {
        StockMovimiento::create([
            'producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id,
            'fecha_produccion' => Carbon::parse($fecha), 'cajones' => $cajones, 'tipo' => 'produccion', 'turno' => 'manana',
        ]);
    }

    /**
     * Sin vencimiento, lo elige como el vendedor: el lote más viejo que alcanza (o el más viejo, si ninguno alcanza).
     *
     * @return array<string, mixed>
     */
    protected function datosPedido(string $estado, int $cajones, int $vendedorId, ?string $vencimiento = null): array
    {
        $vencimiento ??= Sistema::Avicola->usar(function () use ($cajones) {
            $lotes = collect(Stock::vencimientosEnStock()[$this->producto->id.'-'.$this->deposito->id] ?? []);

            return ($lotes->first(fn ($l) => $l['disponibles'] >= $cajones) ?? $lotes->first())['vence'] ?? null;
        });

        return [
            'cliente_id' => $this->cliente->id, 'vendedor_id' => $vendedorId, 'estado' => $estado,
            'fecha' => '2026-12-09 10:00', 'fecha_entrega' => '2026-12-10',
            'items' => [['producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id, 'cajones' => $cajones, 'vencimiento' => $vencimiento]],
        ];
    }
}
