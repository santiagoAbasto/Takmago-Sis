<?php

namespace Tests\Feature\Recyclamen;

use App\Enums\Sistema;
use App\Models\Cliente;
use App\Models\Deposito;
use App\Models\HojaRuta;
use App\Models\Insumo;
use App\Models\InsumoMovimiento;
use App\Models\Pedido;
use App\Models\Producto;
use App\Models\Role;
use App\Models\StockMovimiento;
use App\Models\User;
use App\Support\Stock;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\URL;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/**
 * Recyclamen comparte pantallas y tablas con Avícola: acá se prueba lo que lo hace distinto
 * (un solo depósito, se cuenta en unidades, turno noche) y que un sistema no ve los datos del otro.
 */
class RecyclamenTest extends TestCase
{
    use RefreshDatabase;

    private Deposito $deposito;

    private Producto $producto;

    private Cliente $cliente;

    protected function setUp(): void
    {
        parent::setUp();
        URL::defaults(['sistema' => 'recyclamen']);

        Sistema::Recyclamen->usar(function () {
            $this->deposito = Deposito::create(['nombre' => 'Depósito Recyclamen', 'tipo' => 'productivo', 'lat' => -34.65, 'lng' => -59.43]);
            $this->producto = Producto::create(['codigo' => 'R17VI', 'nombre' => 'R17 Violeta', 'categoria' => 'violeta', 'medida' => 'R17', 'cajones_por_pallet' => 28, 'maples_por_cajon' => 125]);
            $this->cliente = Cliente::create(['nombre' => 'Coto', 'localidad' => 'Hurlingham', 'lat' => -34.58, 'lng' => -58.63]);
        });
    }

    /** @param array<string, string> $permisos */
    private function usuario(array $permisos, bool $chofer = false): User
    {
        $rol = Role::create(['nombre' => 'Rol '.uniqid(), 'permisos' => Role::plano(Sistema::Recyclamen, $permisos), 'es_chofer' => $chofer]);

        return User::factory()->create(['role_id' => $rol->id]);
    }

    private function admin(): User
    {
        return User::factory()->create(['role_id' => Role::create(['nombre' => 'Admin '.uniqid(), 'permisos' => Role::todo('editar')])->id]);
    }

    public function test_los_registros_quedan_en_su_sistema(): void
    {
        $this->assertSame('recyclamen', $this->producto->sistema->value);
        $this->assertSame(0, Producto::count() - Producto::where('sistema', 'recyclamen')->count(), 'fuera de un sistema se ve todo');
        $this->assertSame(0, Sistema::Avicola->usar(fn () => Producto::count()), 'Avícola no ve los productos de Recyclamen');
        $this->assertSame(1, Sistema::Recyclamen->usar(fn () => Producto::count()));
    }

    public function test_un_id_de_otro_sistema_da_404(): void
    {
        $admin = $this->admin();
        $pedidoAvicola = Sistema::Avicola->usar(fn () => Pedido::create([
            'fecha' => now(), 'fecha_entrega' => now(), 'estado' => 'pendiente', 'vendedor_id' => $admin->id, 'created_by' => $admin->id,
            'cliente_id' => Cliente::create(['nombre' => 'Rappi'])->id,
        ]));

        $this->actingAs($admin)->get(route('sistema.pedidos.edit', ['sistema' => 'recyclamen', 'pedido' => $pedidoAvicola->id]))->assertNotFound();
        $this->actingAs($admin)->get(route('sistema.pedidos.edit', ['sistema' => 'avicola', 'pedido' => $pedidoAvicola->id]))->assertOk();
    }

    public function test_el_pedido_sale_del_unico_deposito_y_se_cuenta_en_unidades(): void
    {
        $admin = $this->admin();
        // 2 paquetes = 250 maples, cargados en el turno noche.
        $this->actingAs($admin)->post(route('sistema.produccion.store'), [
            'producto_id' => $this->producto->id, 'turno' => 'noche', 'cajones' => 2,
        ])->assertSessionHasNoErrors();

        $mov = StockMovimiento::withoutGlobalScopes()->firstOrFail();
        $this->assertSame([250, 'noche', $this->deposito->id], [$mov->cajones, $mov->turno, $mov->deposito_id]);

        $this->actingAs($admin)->post(route('sistema.pedidos.store'), [
            'cliente_id' => $this->cliente->id, 'vendedor_id' => $admin->id, 'estado' => 'en_camino',
            'fecha' => '2026-12-09 10:00', 'fecha_entrega' => '2026-12-10',
            'items' => [['producto_id' => $this->producto->id, 'cajones' => 220]],
        ])->assertSessionHasNoErrors();

        $this->assertSame($this->deposito->id, Pedido::withoutGlobalScopes()->firstOrFail()->items()->withoutGlobalScopes()->value('deposito_id'));
        $this->assertSame(30, Sistema::Recyclamen->usar(fn () => Stock::totales()->first()));
    }

    public function test_el_pallet_de_produccion_sale_de_las_medidas_del_producto(): void
    {
        $admin = $this->admin();
        $total = fn () => (int) Sistema::Recyclamen->usar(fn () => StockMovimiento::sum('cajones'));

        // 1 pallet = 28 paquetes de 125 = 3.500; más 3 paquetes.
        $this->actingAs($admin)->post(route('sistema.produccion.store'), [
            'producto_id' => $this->producto->id, 'turno' => 'manana', 'pallets' => 2, 'cajones' => 3,
        ])->assertSessionHasNoErrors();
        $this->assertSame(2 * 3500 + 375, $total());

        // Si en Configuración el pallet pasa a 32 paquetes, cada pallet suma 4.000.
        Sistema::Recyclamen->usar(fn () => $this->producto->update(['cajones_por_pallet' => 32]));
        $this->actingAs($admin)->post(route('sistema.produccion.store'), [
            'producto_id' => $this->producto->id, 'turno' => 'manana', 'pallets' => 1,
        ])->assertSessionHasNoErrors();
        $this->assertSame(7375 + 4000, $total());
    }

    public function test_la_produccion_se_carga_en_pallets_y_paquetes_sin_unidades_sueltas(): void
    {
        $admin = $this->admin();
        $datos = ['producto_id' => $this->producto->id, 'turno' => 'manana'];
        $this->actingAs($admin)->post(route('sistema.produccion.store'), [...$datos, 'cajones' => 1, 'unidades' => 30])->assertSessionHasErrors('unidades');
        $this->assertSame(0, StockMovimiento::withoutGlobalScopes()->count());

        // Un registro viejo de 1 paquete y 75 sueltas se corrige sin perderlas, pero no puede sumar más.
        $registro = Sistema::Recyclamen->usar(fn () => StockMovimiento::create([...$datos, 'deposito_id' => $this->deposito->id, 'fecha_produccion' => '2026-12-10', 'cajones' => 200, 'tipo' => 'produccion']));
        $url = route('sistema.produccion.update', ['movimiento' => $registro->id]);
        $this->actingAs($admin)->put($url, [...$datos, 'cajones' => 1, 'unidades' => 76])->assertSessionHasErrors('unidades');
        $this->actingAs($admin)->put($url, [...$datos, 'pallets' => 1, 'cajones' => 2, 'unidades' => 75])->assertSessionHasNoErrors();
        $this->assertSame(3500 + 250 + 75, Sistema::Recyclamen->usar(fn () => $registro->fresh()?->cajones));
    }

    public function test_imprime_una_etiqueta_por_pallet_sin_mostrar_la_fecha(): void
    {
        $this->travelTo('2026-12-23 14:35');
        $datos = ['producto_id' => $this->producto->id, 'turno' => 'tarde', 'armado_por' => 'Juan y Pedro'];

        $this->actingAs($this->admin())->post(route('sistema.produccion.store'), [...$datos, 'pallets' => 2, 'cajones' => 3])
            ->assertInertiaFlash('etiquetas.pallets', 2);
        $id = StockMovimiento::query()->latest('id')->value('id');

        $html = $this->get(route('sistema.produccion.etiquetas', $id))->assertOk()
            ->assertSeeInOrder(['14:35 hs · Tarde', '357', 'R17 Violeta', '28 paquetes', '3.500 unidades', 'Juan y Pedro', "Pallet {$id}-1", "Pallet {$id}-2"])
            ->assertDontSee("{$id}-3")->assertDontSee('S52')->getContent();
        $this->assertDoesNotMatchRegularExpression('/2026|23\/12|dic/i', $html, 'la etiqueta llega al cliente: no lleva la fecha');

        // Sin un pallet completo no hay etiqueta, y otro sistema no la ve.
        $this->post(route('sistema.produccion.store'), [...$datos, 'cajones' => 5]);
        $this->get(route('sistema.produccion.etiquetas', StockMovimiento::query()->latest('id')->value('id')))->assertNotFound();
        $this->get(route('sistema.produccion.etiquetas', ['sistema' => 'avicola', 'movimiento' => $id]))->assertNotFound();
        $this->actingAs($this->usuario(['stock' => 'editar']))->get(route('sistema.produccion.etiquetas', $id))->assertForbidden();
    }

    public function test_avisa_los_productos_e_insumos_debajo_del_minimo(): void
    {
        $admin = $this->admin();
        // Mínimo de 10 paquetes (1.250 maples) y hay 1.200; el otro producto no tiene mínimo y no avisa.
        // De los insumos avisan el que bajó del mínimo y el que se terminó, no el que nunca se cargó.
        [$tinta, $terminado] = Sistema::Recyclamen->usar(function () {
            $this->producto->update(['stock_minimo' => 10]);
            Producto::create(['codigo' => 'R13NA', 'nombre' => 'R13 Natural', 'categoria' => 'natural', 'medida' => 'R13', 'cajones_por_pallet' => 28, 'maples_por_cajon' => 125]);
            StockMovimiento::create(['producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id, 'fecha_produccion' => '2026-12-10', 'cajones' => 1200, 'tipo' => 'produccion']);
            $tinta = Insumo::create(['codigo' => 'TIN', 'nombre' => 'Tinta', 'categoria' => 'Tintas', 'unidad' => 'tachos', 'stock_minimo' => 2]);
            InsumoMovimiento::create(['insumo_id' => $tinta->id, 'deposito_id' => $this->deposito->id, 'cantidad' => 1.5, 'tipo' => 'ingreso']);

            Insumo::create(['codigo' => 'ACE', 'nombre' => 'Aceite', 'categoria' => 'Químicos', 'unidad' => 'litros']);
            $terminado = Insumo::create(['codigo' => 'AKD', 'nombre' => 'AKD', 'categoria' => 'Químicos', 'unidad' => 'litros']);
            foreach (['ingreso' => 20, 'consumo' => -20] as $tipo => $cantidad) {
                InsumoMovimiento::create(['insumo_id' => $terminado->id, 'deposito_id' => $this->deposito->id, 'cantidad' => $cantidad, 'tipo' => $tipo]);
            }

            return [$tinta, $terminado];
        });

        $this->actingAs($admin)->get(route('sistema.dashboard'))->assertInertia(fn (Assert $page) => $page
            ->where('avisosStock', 3)
            ->where('reponer.productos', [['producto_id' => $this->producto->id, 'cajones' => 1200, 'minimo' => 1250, 'estado' => 'bajo']])
            ->where('reponer.insumos.0.id', $terminado->id)->where('reponer.insumos.0.estado', 'sin_stock')
            ->where('reponer.insumos.1.id', $tinta->id)->where('reponer.insumos.1.estado', 'bajo'));

        // Al llegar al mínimo deja de avisar, y quien no ve el stock no recibe el número.
        Sistema::Recyclamen->usar(fn () => StockMovimiento::create(['producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id, 'fecha_produccion' => '2026-12-10', 'cajones' => 50, 'tipo' => 'produccion']));
        $this->actingAs($admin)->get(route('sistema.dashboard'))->assertInertia(fn (Assert $page) => $page->where('avisosStock', 2)->where('reponer.productos', []));
        $this->actingAs($this->usuario(['dashboard' => 'ver']))->get(route('sistema.dashboard'))->assertInertia(fn (Assert $page) => $page->where('avisosStock', 0));
    }

    public function test_la_produccion_descuenta_los_insumos_por_pallet(): void
    {
        $admin = $this->admin();
        $bolsas = Sistema::Recyclamen->usar(function () {
            $insumo = Insumo::create(['codigo' => 'B17G', 'nombre' => 'Bolsas R17', 'categoria' => 'Pallets y bolsas', 'unidad' => 'unidades', 'descuento_automatico' => true]);
            $insumo->productos()->attach($this->producto->id, ['por_pallet' => 28]);

            return $insumo;
        });
        $saldo = fn () => (float) Sistema::Recyclamen->usar(fn () => InsumoMovimiento::query()->where('insumo_id', $bolsas->id)->sum('cantidad'));

        // 1 pallet (28 paquetes) y 19 paquetes: una bolsa por paquete.
        $this->actingAs($admin)->post(route('sistema.produccion.store'), [
            'producto_id' => $this->producto->id, 'turno' => 'manana', 'pallets' => 1, 'cajones' => 19,
        ])->assertSessionHasNoErrors();
        $this->assertSame(-47.0, $saldo());

        // Si se corrige a 2 pallets, se recalcula; si se borra, vuelve todo.
        $registro = Sistema::Recyclamen->usar(fn () => StockMovimiento::firstOrFail());
        $this->actingAs($admin)->put(route('sistema.produccion.update', ['movimiento' => $registro->id]), [
            'producto_id' => $this->producto->id, 'turno' => 'manana', 'pallets' => 2,
        ])->assertSessionHasNoErrors();
        $this->assertSame(-56.0, $saldo());

        $this->actingAs($admin)->delete(route('sistema.produccion.destroy', ['movimiento' => $registro->id]));
        $this->assertSame(0.0, $saldo());
    }

    public function test_la_migracion_carga_los_consumos_de_recyclamen_sobre_lo_que_ya_existe(): void
    {
        [$natural, $akd, $bolsas] = Sistema::Recyclamen->usar(fn () => [
            Producto::create(['codigo' => 'R13NA', 'nombre' => 'R13 Natural', 'categoria' => 'natural', 'medida' => 'R13', 'cajones_por_pallet' => 28, 'maples_por_cajon' => 125]),
            Insumo::create(['codigo' => 'AKD', 'nombre' => 'AKD', 'categoria' => 'Químicos', 'unidad' => 'litros']),
            Insumo::create(['codigo' => 'B13G', 'nombre' => 'Bolsas R13 grandes', 'categoria' => 'Pallets y bolsas', 'unidad' => 'pallets']),
        ]);
        $migracion = require database_path('migrations/2026_12_16_150000_consumos_por_pallet_de_recyclamen.php');
        $migracion->up();
        $migracion->up(); // Se puede correr de nuevo sin duplicar nada.
        (require database_path('migrations/2026_12_16_160000_bolsas_de_recyclamen_en_pallets.php'))->up();

        $consumo = fn (Insumo $i, Producto $p) => DB::table('insumo_producto')->where('insumo_id', $i->id)->where('producto_id', $p->id)->value('por_pallet');
        $this->assertEquals(1.4, $consumo($akd, $this->producto));
        $this->assertEquals(1.4, $consumo($akd, $natural));
        $this->assertTrue((bool) $akd->fresh()?->descuento_automatico);
        // Bolsas: siguen en pallets (como en el Figma), sin consumo ni descuento hasta saber cuántas trae un pallet.
        $this->assertNull($consumo($bolsas, $natural));
        $this->assertSame('pallets', $bolsas->fresh()?->unidad);
        $this->assertFalse((bool) $bolsas->fresh()?->descuento_automatico);
        // El antiespumante no existía: se crea una sola vez, con su consumo en los dos productos.
        $this->assertSame(1, DB::table('insumos')->where('codigo', 'ANT')->count());
        $this->assertSame(2, DB::table('insumo_producto')->where('insumo_id', DB::table('insumos')->where('codigo', 'ANT')->value('id'))->count());
    }

    public function test_las_bolsas_pasan_a_unidades_con_el_stock_contado_y_descuentan_solas(): void
    {
        $bolsas = Sistema::Recyclamen->usar(function () {
            $insumo = Insumo::create(['codigo' => 'B17G', 'nombre' => 'Bolsas R17 grandes', 'categoria' => 'Pallets y bolsas', 'unidad' => 'pallets']);
            InsumoMovimiento::create(['insumo_id' => $insumo->id, 'deposito_id' => $this->deposito->id, 'cantidad' => 3.5, 'tipo' => 'ingreso']);

            return $insumo;
        });
        $saldo = fn () => (float) DB::table('insumo_movimientos')->where('insumo_id', $bolsas->id)->sum('cantidad');
        $migracion = require database_path('migrations/2026_12_18_100000_bolsas_de_recyclamen_en_unidades.php');
        $migracion->up();
        $migracion->up(); // Corrida de nuevo no suma otro ajuste.

        // Los 3,5 pallets viejos se reemplazan por las 42.000 bolsas contadas.
        $this->assertSame(42000.0, $saldo());
        $this->assertSame('unidades', $bolsas->fresh()?->unidad);
        $this->assertTrue((bool) $bolsas->fresh()?->descuento_automatico);

        // 1 pallet de R17 (28 paquetes): una bolsa por paquete.
        $this->actingAs($this->admin())->post(route('sistema.produccion.store'), [
            'producto_id' => $this->producto->id, 'turno' => 'manana', 'pallets' => 1,
        ])->assertSessionHasNoErrors();
        $this->assertSame(41972.0, $saldo());
    }

    public function test_el_stock_provisorio_no_pisa_un_stock_real(): void
    {
        [$carton, $anti] = Sistema::Recyclamen->usar(function () {
            $carton = Insumo::create(['codigo' => 'CAR', 'nombre' => 'Cartón', 'categoria' => 'Materia prima', 'unidad' => 'kilos']);
            $anti = Insumo::create(['codigo' => 'ANT', 'nombre' => 'Antiespumante', 'categoria' => 'Químicos', 'unidad' => 'litros']);
            // El cartón ya se consumió solo (sin stock cargado); el antiespumante tiene un ingreso real.
            InsumoMovimiento::create(['insumo_id' => $carton->id, 'deposito_id' => $this->deposito->id, 'cantidad' => -350, 'tipo' => 'consumo']);
            InsumoMovimiento::create(['insumo_id' => $anti->id, 'deposito_id' => $this->deposito->id, 'cantidad' => 10, 'tipo' => 'ingreso']);

            return [$carton, $anti];
        });
        $saldo = fn (Insumo $i) => (float) DB::table('insumo_movimientos')->where('insumo_id', $i->id)->sum('cantidad');
        $migracion = require database_path('migrations/2026_12_18_110000_stock_provisorio_de_carton_y_antiespumante.php');
        $migracion->up();
        $migracion->up();

        $this->assertSame(20000.0, $saldo($carton));
        $this->assertSame(10.0, $saldo($anti));
    }

    public function test_un_cliente_compartido_se_ve_y_recibe_pedidos_en_los_dos_sistemas(): void
    {
        $admin = $this->admin();
        [$compartido, $propio] = Sistema::Avicola->usar(fn () => [
            Cliente::create(['nombre' => 'Carrefour', 'compartido' => true]),
            Cliente::create(['nombre' => 'Granja Avícola']),
        ]);
        $pedido = fn (Cliente $c) => $this->actingAs($admin)->post(route('sistema.pedidos.store'), [
            'cliente_id' => $c->id, 'vendedor_id' => $admin->id, 'estado' => 'pendiente',
            'fecha' => '2026-12-09 10:00', 'fecha_entrega' => '2026-12-10',
            'items' => [['producto_id' => $this->producto->id, 'cajones' => 10]],
        ]);

        $this->assertSame(['Carrefour', 'Coto'], Sistema::Recyclamen->usar(fn () => Cliente::query()->orderBy('nombre')->pluck('nombre')->all()));
        $pedido($compartido)->assertSessionHasNoErrors();
        $pedido($propio)->assertSessionHasErrors('cliente_id');

        // Con pedidos en Recyclamen, desde Avícola ya no se puede dejar de compartir.
        $this->actingAs($admin)->put(route('sistema.config.clientes.update', ['sistema' => 'avicola', 'cliente' => $compartido->id]), ['nombre' => 'Carrefour', 'compartido' => false])
            ->assertSessionHasErrors('compartido');
    }

    public function test_el_turno_noche_es_solo_de_recyclamen(): void
    {
        $admin = $this->admin();
        $avicola = Sistema::Avicola->usar(fn () => [
            Deposito::create(['nombre' => 'Cyclamen', 'tipo' => 'productivo']),
            Producto::create(['codigo' => 'B1', 'nombre' => 'Blanco 1', 'categoria' => 'blanco', 'cajones_por_pallet' => 24]),
        ]);

        $this->actingAs($admin)->post(route('sistema.produccion.store', ['sistema' => 'avicola']), [
            'producto_id' => $avicola[1]->id, 'deposito_id' => $avicola[0]->id, 'turno' => 'noche', 'cajones' => 5,
        ])->assertSessionHasErrors('turno');
    }

    public function test_un_producto_de_otro_sistema_no_se_puede_pedir(): void
    {
        $admin = $this->admin();
        $huevo = Sistema::Avicola->usar(fn () => Producto::create(['codigo' => 'B1', 'nombre' => 'Blanco 1', 'categoria' => 'blanco']));

        $this->actingAs($admin)->post(route('sistema.pedidos.store'), [
            'cliente_id' => $this->cliente->id, 'vendedor_id' => $admin->id, 'estado' => 'pendiente',
            'fecha' => '2026-12-09 10:00', 'fecha_entrega' => '2026-12-10',
            'items' => [['producto_id' => $huevo->id, 'cajones' => 10]],
        ])->assertSessionHasErrors('items.0.producto_id');
    }

    public function test_los_permisos_son_por_sistema(): void
    {
        $soloAvicola = User::factory()->create(['role_id' => Role::create([
            'nombre' => 'Vendedor avícola', 'permisos' => Role::plano(Sistema::Avicola, ['pedidos' => 'editar']),
        ])->id]);

        $this->actingAs($soloAvicola)->get(route('sistema.pedidos.index', ['sistema' => 'avicola']))->assertOk();
        // Cada request deja su sistema como valor por defecto de route(): acá se nombra siempre.
        $this->actingAs($soloAvicola)->get(route('sistema.pedidos.index', ['sistema' => 'recyclamen']))->assertForbidden();
        $this->actingAs($soloAvicola)->get(route('sistema.config.depositos.index', ['sistema' => 'recyclamen']))->assertForbidden();
    }

    public function test_editar_un_rol_en_recyclamen_no_toca_sus_permisos_de_avicola(): void
    {
        $admin = $this->admin();
        $rol = Role::create(['nombre' => 'Vendedor', 'permisos' => Role::todo('ver')]);

        $this->actingAs($admin)->put(route('sistema.config.roles.update', ['rol' => $rol->id]), [
            'permisos' => [...Role::todoEn(Sistema::Recyclamen, 'ninguno'), 'pedidos' => 'editar'],
        ])->assertSessionHasNoErrors();

        $rol->refresh();
        $this->assertSame('editar', $rol->nivel('pedidos', Sistema::Recyclamen));
        $this->assertSame('ninguno', $rol->nivel('stock', Sistema::Recyclamen));
        $this->assertSame('ver', $rol->nivel('stock', Sistema::Avicola), 'Avícola queda como estaba');
    }

    public function test_choferes_y_vendedores_son_los_del_sistema(): void
    {
        $admin = $this->admin();
        $choferRecyclamen = $this->usuario(['hoja_ruta' => 'editar'], chofer: true);
        $choferAvicola = User::factory()->create(['role_id' => Role::create([
            'nombre' => 'Chofer', 'es_chofer' => true, 'permisos' => Role::plano(Sistema::Avicola, ['hoja_ruta' => 'editar']),
        ])->id]);

        $this->actingAs($admin)->get(route('sistema.pedidos.create'))
            ->assertInertia(fn ($page) => $page
                ->where('choferes', fn ($c) => collect($c)->pluck('id')->all() === [$choferRecyclamen->id])
                ->etc());
        $this->assertNotNull($choferAvicola);
    }

    public function test_las_pantallas_abren(): void
    {
        $admin = $this->admin();

        foreach ([
            'sistema.dashboard', 'sistema.pedidos.index', 'sistema.pedidos.create', 'sistema.hoja-ruta.index',
            'sistema.produccion.create', 'sistema.produccion.index', 'sistema.ingreso-insumos.create', 'sistema.ingreso-insumos.index',
            'sistema.stock.index', 'sistema.stock.insumos', 'sistema.reporte.index', 'sistema.config.index',
            'sistema.config.usuarios.index', 'sistema.config.roles.index', 'sistema.config.productos.index',
            'sistema.config.clientes.index', 'sistema.config.insumos.index',
        ] as $ruta) {
            $this->actingAs($admin)->get(route($ruta))->assertOk();
        }
    }

    public function test_la_hoja_de_ruta_se_arma_sin_elegir_deposito(): void
    {
        $admin = $this->admin();
        $pedido = Sistema::Recyclamen->usar(fn () => Pedido::create([
            'fecha' => now(), 'fecha_entrega' => '2026-12-10', 'estado' => 'para_despachar',
            'cliente_id' => $this->cliente->id, 'vendedor_id' => $admin->id, 'created_by' => $admin->id,
        ]));

        $this->actingAs($admin)->post(route('sistema.hoja-ruta.store'), ['pedidos' => [$pedido->id], 'fecha' => '2026-12-10'])
            ->assertSessionHasNoErrors();

        $hoja = HojaRuta::withoutGlobalScopes()->firstOrFail();
        $this->assertSame([$this->deposito->id, 'recyclamen'], [$hoja->deposito_id, $hoja->sistema->value]);
        $this->assertSame('recta', $hoja->ruta['motor'], 'en los tests no hay motor de ruteo: se estima en línea recta');
    }
}
