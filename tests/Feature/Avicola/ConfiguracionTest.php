<?php

namespace Tests\Feature\Avicola;

use App\Models\Cliente;
use App\Models\Deposito;
use App\Models\Insumo;
use App\Models\Producto;
use App\Models\Role;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** Alta, edición y baja de cada sección de Configuración, de punta a punta contra la base. */
class ConfiguracionTest extends TestCase
{
    use CreaAvicola, RefreshDatabase;

    /** @return array<string, array{0: string, 1: class-string<Model>, 2: array<string, mixed>, 3: array<string, mixed>}> */
    public static function secciones(): array
    {
        return [
            'productos' => ['productos', Producto::class, ['codigo' => 'C9', 'nombre' => 'Color 9', 'categoria' => 'color', 'cajones_por_pallet' => 20, 'orden' => null], ['nombre' => 'Color nueve']],
            'clientes' => ['clientes', Cliente::class, ['nombre' => 'Día %', 'localidad' => 'Morón', 'lat' => -34.65, 'lng' => -58.62], ['nombre' => 'Día Morón']],
            'depositos' => ['depositos', Deposito::class, ['nombre' => 'La Taba', 'tipo' => 'productivo'], ['nombre' => 'La Taba 2']],
            'insumos' => ['insumos', Insumo::class, ['codigo' => 'E1', 'nombre' => 'Estuche x6', 'categoria' => 'Cajas y estuches', 'unidad' => 'unidades'], ['nombre' => 'Estuche x12']],
            'roles' => ['roles', Role::class, ['nombre' => 'Vendedor'], ['nombre' => 'Ventas']],
            'usuarios' => ['usuarios', User::class, ['name' => 'Ana Gómez', 'email' => 'ana@takmago.com.ar', 'password' => 'una-clave-larga-1'], ['name' => 'Ana María Gómez']],
        ];
    }

    /**
     * @param  class-string<Model>  $modelo
     * @param  array<string, mixed>  $alta
     * @param  array<string, mixed>  $cambio
     */
    #[DataProvider('secciones')]
    public function test_alta_edicion_y_baja(string $seccion, string $modelo, array $alta, array $cambio): void
    {
        $admin = $this->admin();
        if ($seccion === 'usuarios') {
            $alta['role_id'] = $admin->role_id;
        }
        $antes = $modelo::count();

        $this->actingAs($admin)->post(route("sistema.config.{$seccion}.store"), $alta)->assertSessionHasNoErrors();
        $registro = $modelo::query()->latest('id')->firstOrFail();
        $this->assertSame($antes + 1, $modelo::count());

        $parametro = ['usuarios' => 'usuario', 'roles' => 'rol', 'productos' => 'producto', 'clientes' => 'cliente', 'depositos' => 'deposito', 'insumos' => 'insumo'][$seccion];
        $datos = $seccion === 'usuarios' ? [...$alta, 'password' => null, ...$cambio] : [...$alta, ...$cambio];
        $this->actingAs($admin)->put(route("sistema.config.{$seccion}.update", [$parametro => $registro]), $datos)->assertSessionHasNoErrors();
        foreach ($cambio as $campo => $valor) {
            $this->assertSame($valor, $registro->refresh()->{$campo});
        }

        $this->actingAs($admin)->delete(route("sistema.config.{$seccion}.destroy", [$parametro => $registro]))->assertRedirect();
        $this->assertModelMissing($registro);
    }

    public function test_el_alta_de_insumo_arma_el_codigo_con_el_nombre(): void
    {
        $admin = $this->admin();
        $alta = fn (string $nombre) => $this->actingAs($admin)->post(route('sistema.config.insumos.store'), [
            'nombre' => $nombre, 'categoria' => 'Cajas y estuches', 'unidad' => 'unidades',
        ])->assertSessionHasNoErrors();

        $alta('Cartón');
        $alta('Cartón corrugado');
        $alta('Cartón');
        $alta('Bolsas R17 chicas');

        $this->assertSame(['CAR', 'CC', 'CAR2', 'BR17C'], Insumo::query()->latest('id')->take(4)->pluck('codigo')->reverse()->values()->all());

        // Al editar, el código se sigue pudiendo cambiar pero no dejar vacío.
        $insumo = Insumo::query()->where('codigo', 'CAR')->firstOrFail();
        $this->actingAs($admin)->put(route('sistema.config.insumos.update', ['insumo' => $insumo]), [
            'codigo' => '', 'nombre' => 'Cartón', 'categoria' => 'Cajas y estuches', 'unidad' => 'unidades',
        ])->assertSessionHasErrors('codigo');
    }

    public function test_el_insumo_guarda_su_consumo_por_pallet_en_cada_producto(): void
    {
        $admin = $this->admin();
        $producto = Producto::create(['codigo' => 'B1', 'nombre' => 'Blanco 1', 'categoria' => 'blanco', 'cajones_por_pallet' => 24]);

        $this->actingAs($admin)->post(route('sistema.config.insumos.store'), [
            'nombre' => 'Cartón violeta', 'categoria' => 'Maples', 'unidad' => 'unidades',
            'productos' => [$producto->id], 'consumos' => [$producto->id => 2880], 'descuento_automatico' => true,
        ])->assertSessionHasNoErrors();

        $this->assertSame(2880.0, (float) Insumo::query()->firstOrFail()->productos()->firstOrFail()->getRelationValue('pivot')?->getAttribute('por_pallet'));
        $this->actingAs($admin)->get(route('sistema.config.insumos.index'))
            ->assertInertia(fn ($page) => $page->where('insumos.0.consumos.'.$producto->id, 2880)->where('insumos.0.descuento_automatico', true)->etc());
    }

    public function test_solo_ver_no_permite_cambiar_la_configuracion(): void
    {
        $lector = $this->usuario(['productos' => 'ver']);

        $this->actingAs($lector)->get(route('sistema.config.productos.index'))->assertOk();
        $this->actingAs($lector)->post(route('sistema.config.productos.store'), ['codigo' => 'X', 'nombre' => 'X', 'categoria' => 'blanco'])->assertForbidden();
    }
}
