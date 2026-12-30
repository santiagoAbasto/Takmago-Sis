<?php

namespace Tests\Feature\Avicola;

use App\Enums\Sistema;
use App\Models\Deposito;
use App\Models\PalletSalida;
use App\Models\Pedido;
use App\Models\Producto;
use App\Models\Role;
use App\Models\StockMovimiento;
use App\Models\User;
use App\Support\Etiqueta;
use App\Support\Pallets;
use App\Support\Stock;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** La etiqueta de cada pallet y lo que pasa al escanearla: de cuándo es, a qué pedido fue y cuánto stock queda. */
class PalletsTest extends TestCase
{
    use CreaAvicola, RefreshDatabase;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-30 14:35');
        $this->crearBase();
        $this->admin = $this->admin();
        $this->actingAs($this->admin);
    }

    private function armar(int $pallets, int $cajones = 0): StockMovimiento
    {
        $this->post(route('sistema.produccion.store'), [
            'producto_id' => $this->producto->id, 'deposito_id' => $this->deposito->id, 'turno' => 'tarde',
            'armado_por' => 'Juan y Pedro', 'pallets' => $pallets, 'cajones' => $cajones,
        ])->assertSessionHasNoErrors();

        return StockMovimiento::query()->latest('id')->firstOrFail();
    }

    private function pedido(int $cajones, ?string $vence = null): Pedido
    {
        $this->post(route('sistema.pedidos.store'), $this->datosPedido('pendiente', $cajones, $this->admin->id, $vence))->assertSessionHasNoErrors();

        return Pedido::query()->latest('id')->firstOrFail();
    }

    private function enStock(): int
    {
        return Sistema::Avicola->usar(fn () => (int) Stock::totales()->sum());
    }

    public function test_el_huevo_tambien_lleva_etiqueta_y_lo_que_no_va_en_pallet_no(): void
    {
        $m = $this->armar(2, 3);
        $this->get(route('sistema.produccion.etiquetas', $m))->assertOk()
            ->assertSeeInOrder(['Avícola', '14:35 hs · Tarde', '364', 'Blanco 1', '24 cajones', '288 maples', 'Juan y Pedro', "Pallet {$m->id}-1", "Pallet {$m->id}-2"])
            ->assertDontSee("{$m->id}-3")->assertDontSee('2026')->assertDontSee('S53');

        $this->producto = Producto::create(['codigo' => 'SU', 'nombre' => 'Sucio', 'categoria' => 'descarte', 'maples_por_cajon' => 12]);
        $this->get(route('sistema.produccion.etiquetas', $this->armar(0, 30)))->assertNotFound();
    }

    public function test_la_etiqueta_se_configura_por_sistema(): void
    {
        $m = $this->armar(1);
        $arma = fn () => Sistema::Avicola->usar(fn () => Etiqueta::armar($m->fresh(), 1, Sistema::Avicola, Etiqueta::config()));

        // De entrada: el QR lleva todo menos la fecha y la semana, y la barra el código de día con el número de pallet.
        $this->assertSame("Takmago Avicola | Blanco 1 | Dia 364 | 14:35 hs | Turno Tarde | 1 pallet, 24 cajones, 288 maples | Armo Juan y Pedro | Pallet {$m->id}-1", $arma()['qr']);
        $this->assertSame("364-{$m->id}-1", $arma()['barras']);

        $config = ['etiqueta' => ['dia', 'semana', 'letra', 'texto', 'fecha', 'vencimiento'], 'qr' => ['semana', 'vencimiento'], 'texto' => 'LÍNEA 2', 'barras' => 'pallet', 'con_qr' => true];
        $this->put(route('sistema.config.etiqueta.update'), $config)->assertSessionHasNoErrors();
        $this->assertSame("Takmago Avicola | Blanco 1 | Semana 53 | Vence 03/01/2027 | Pallet {$m->id}-1", $arma()['qr']);
        $this->assertSame("{$m->id}-1", $arma()['barras']);
        $this->get(route('sistema.produccion.etiquetas', $m))->assertSeeInOrder(['364', 'S53 · T · LÍNEA 2', 'Fecha: 30/12/2026', 'Vence: 03/01/2027'])
            ->assertDontSee('Armó')->assertDontSee('24 cajones');

        // La vista previa usa lo que hay en pantalla, sin guardar ni imprimir.
        $this->get(route('sistema.config.etiqueta.muestra', [...$config, 'texto' => 'PRUEBA', 'con_qr' => 0]))->assertOk()
            ->assertSee('PRUEBA')->assertDontSee('print()', false)->assertDontSee('Al escanear el QR');
        $this->assertSame('S53 · T · LÍNEA 2', $arma()['grandes'][1]['texto']);

        $this->actingAs($this->usuario(['productos' => 'ver']))->get(route('sistema.config.etiqueta.edit'))->assertOk();
        $this->put(route('sistema.config.etiqueta.update'), $config)->assertForbidden();

        // Recyclamen sigue con la suya, y el maple no tiene vencimiento para elegir.
        $this->assertSame(Etiqueta::INICIAL, Sistema::Recyclamen->usar(fn () => Etiqueta::config()));
        $this->actingAs($this->admin)->put(route('sistema.config.etiqueta.update', ['sistema' => 'recyclamen']), $config)->assertSessionHasErrors('etiqueta.5');
    }

    public function test_lee_el_qr_la_barra_y_un_lector_con_otro_teclado(): void
    {
        $m = $this->armar(2);
        $qr = Sistema::Avicola->usar(fn () => Etiqueta::armar($m, 2, Sistema::Avicola, Etiqueta::INICIAL)['qr']);
        $lee = fn (string $texto, Sistema $s = Sistema::Avicola) => $s->usar(function () use ($texto) {
            $leido = Pallets::leer($texto);

            return $leido ? $leido[0]->id.'-'.$leido[1] : null;
        });

        foreach ([$qr, "364-{$m->id}-2", "{$m->id}-2", " {$m->id}-2\r\n", "364'{$m->id}'2"] as $texto) {
            $this->assertSame("{$m->id}-2", $lee((string) $texto), (string) $texto);
        }

        foreach (["{$m->id}-3", "{$m->id}-0", '999999-1', '364', 'hola', ''] as $texto) {
            $this->assertNull($lee($texto), $texto);
        }

        $this->assertNull($lee("{$m->id}-2", Sistema::Recyclamen), 'una etiqueta de Avícola no vale en Recyclamen');
    }

    public function test_escanear_para_un_pedido_no_descuenta_dos_veces(): void
    {
        $m = $this->armar(3);
        $pedido = $this->pedido(48);
        $this->assertSame(24, $this->enStock(), 'el pedido ya descontó al cargarse');

        foreach ([1, 2] as $n) {
            $this->post(route('sistema.escaneo.pedido'), ['codigo' => "364-{$m->id}-{$n}", 'pedido' => $pedido->id])
                ->assertSessionHasNoErrors()->assertRedirect(route('sistema.escaneo.index', ['pedido' => $pedido->id]));
        }

        $this->assertSame(24, $this->enStock());
        $this->assertSame(48, (int) $pedido->items()->sum('cajones'));

        // El mismo pallet no sale dos veces, ni para otro pedido.
        $this->post(route('sistema.escaneo.pedido'), ['codigo' => "{$m->id}-1", 'pedido' => $pedido->id])->assertSessionHasErrors('codigo');
        $this->get(route('sistema.escaneo.index', ['codigo' => "{$m->id}-1", 'pedido' => $pedido->id]))->assertInertia(fn (Assert $page) => $page
            ->where('pallet.dia', '364')->where('pallet.vence', '2027-01-03')->where('pallet.armado_por', 'Juan y Pedro')->where('pallet.restante', 0)
            ->where('pallet.salidas.0.pedido', $pedido->id)->where('pallet.salidas.0.cliente', 'Coto')
            // Todo el lote: dos salieron y uno sigue en el depósito.
            ->where('pallet.lote', fn ($lote) => collect($lote)->pluck('restante')->all() === [0, 0, 24])
            ->where('pedido.lineas.0.escaneado', 48)->has('pedido.pallets', 2));
    }

    public function test_lo_que_el_pallet_trae_de_mas_se_suma_al_pedido_y_baja_del_stock(): void
    {
        $m = $this->armar(2);
        $pedido = $this->pedido(10);

        // Pide 10 y el pallet trae 24: no suma solo, pregunta cuánto.
        $this->post(route('sistema.escaneo.pedido'), ['codigo' => "{$m->id}-1", 'pedido' => $pedido->id])
            ->assertRedirect(route('sistema.escaneo.index', ['pedido' => $pedido->id, 'codigo' => "{$m->id}-1"]));
        $this->assertSame(0, PalletSalida::count());
        $this->get(route('sistema.escaneo.index', ['pedido' => $pedido->id, 'codigo' => "{$m->id}-1"]))
            ->assertInertia(fn (Assert $page) => $page->where('pendiente', 10)->where('pallet.restante', 24));

        // Una parte: el pallet queda empezado y el pedido igual.
        $this->post(route('sistema.escaneo.pedido'), ['codigo' => "{$m->id}-1", 'pedido' => $pedido->id, 'cajones' => 10])->assertSessionHasNoErrors();
        $this->assertSame([10, 38], [(int) $pedido->items()->sum('cajones'), $this->enStock()]);
        $this->post(route('sistema.escaneo.pedido'), ['codigo' => "{$m->id}-1", 'pedido' => $pedido->id, 'cajones' => 15])->assertSessionHasErrors('cajones');

        // Uno entero que nadie pidió: se suma al pedido y recién ahí baja.
        $this->post(route('sistema.escaneo.pedido'), ['codigo' => "{$m->id}-2", 'pedido' => $pedido->id, 'cajones' => 24])->assertSessionHasNoErrors();
        $this->assertSame([34, 14], [(int) $pedido->items()->sum('cajones'), $this->enStock()]);

        // Deshacerlo deja el pedido con lo que pedía.
        $salida = PalletSalida::query()->latest('id')->firstOrFail();
        $this->delete(route('sistema.escaneo.destroy', $salida))->assertRedirect();
        $this->assertSame([10, 38], [(int) $pedido->items()->sum('cajones'), $this->enStock()]);

        // El segundo toque de un doble clic, que llega con la fila ya borrada, no cambia nada.
        Sistema::Avicola->usar(fn () => Pallets::deshacer($salida, $this->admin->id));
        $this->assertSame([10, 38], [(int) $pedido->items()->sum('cajones'), $this->enStock()]);
    }

    public function test_el_stock_sale_del_lote_del_pallet_que_se_cargo(): void
    {
        $otro = Deposito::create(['nombre' => 'La Taba', 'tipo' => 'venta', 'lat' => -34.6, 'lng' => -58.6]);
        $this->producir(24, '2026-12-28');
        $m = $this->armar(1);
        // Pide el lote viejo (vence el 1/1) pero carga el pallet de hoy (vence el 3/1).
        $pedido = $this->pedido(24, '2027-01-01');
        $this->post(route('sistema.escaneo.pedido'), ['codigo' => "{$m->id}-1", 'pedido' => $pedido->id])->assertSessionHasNoErrors();

        $item = $pedido->items()->sole();
        $this->assertSame(['2027-01-03', 24], [$item->vencimiento?->toDateString(), $item->cajones]);
        $this->assertSame([['2026-12-28', 24]], Sistema::Avicola->usar(fn () => Stock::lotes()->map(fn ($l) => [$l['fecha'], $l['cajones']])->values()->all()));

        // A mano no se puede bajar ni mandar a otro lote lo que ya se escaneó; el resto del pedido sí se edita.
        $datos = $this->datosPedido('en_preparacion', 24, $this->admin->id, '2027-01-03');
        $this->put(route('sistema.pedidos.update', $pedido), $datos)->assertSessionHasNoErrors();
        $this->put(route('sistema.pedidos.update', $pedido), array_replace_recursive($datos, ['items' => [['cajones' => 20]]]))->assertSessionHasErrors('items');
        $this->put(route('sistema.pedidos.update', $pedido), array_replace_recursive($datos, ['items' => [['vencimiento' => '2027-01-01']]]))->assertSessionHasErrors('items');
        $this->assertSame(24, $pedido->items()->sole()->cajones);

        // La producción del pallet escaneado tampoco cambia, salvo el turno y quién lo armó.
        $registro = ['producto_id' => $m->producto_id, 'deposito_id' => $m->deposito_id, 'turno' => 'manana', 'armado_por' => 'Ana', 'pallets' => 1];
        $this->put(route('sistema.produccion.update', $m), $registro)->assertSessionHasNoErrors();
        $this->assertSame('Ana', $m->fresh()?->armado_por);
        $this->put(route('sistema.produccion.update', $m), [...$registro, 'pallets' => 2])->assertSessionHasErrors('cajones');
        $this->put(route('sistema.produccion.update', $m), [...$registro, 'deposito_id' => $otro->id])->assertSessionHasErrors('cajones');
        $this->delete(route('sistema.produccion.destroy', $m));
        $this->assertModelExists($m);

        // Cancelado el pedido, el pallet y el stock vuelven; y a un pedido que ya salió no se le suma nada.
        $this->put(route('sistema.pedidos.update', $pedido), [...$datos, 'estado' => 'cancelado', 'motivo' => 'No lo quieren'])->assertSessionHasNoErrors();
        $this->assertSame([0, 48], [PalletSalida::count(), $this->enStock()]);
        $this->post(route('sistema.escaneo.pedido'), ['codigo' => "{$m->id}-1", 'pedido' => $pedido->id])->assertSessionHasErrors('codigo');
    }

    public function test_un_pallet_se_saca_del_stock_general_con_motivo(): void
    {
        $m = $this->armar(2);
        $datos = ['codigo' => "{$m->id}-2", 'cajones' => 24];
        $this->post(route('sistema.escaneo.stock'), $datos)->assertSessionHasErrors('motivo');
        $this->post(route('sistema.escaneo.stock'), [...$datos, 'motivo' => 'Se cayó'])->assertSessionHasNoErrors();
        $this->assertSame(24, $this->enStock());

        $ajuste = StockMovimiento::query()->where('tipo', 'ajuste')->sole();
        $this->assertSame([-24, 48, "Pallet {$m->id}-2: Se cayó", $this->admin->id], [$ajuste->cajones, $ajuste->saldo_anterior, $ajuste->motivo, $ajuste->user_id]);
        $this->post(route('sistema.escaneo.stock'), [...$datos, 'motivo' => 'Otra vez'])->assertSessionHasErrors('codigo');

        // Deshacer no borra el ajuste: deja otro que lo compensa.
        $salida = PalletSalida::sole();
        $this->delete(route('sistema.escaneo.destroy', $salida));
        Sistema::Avicola->usar(fn () => Pallets::deshacer($salida, $this->admin->id));
        $this->assertSame([48, 2, 0], [$this->enStock(), StockMovimiento::query()->where('tipo', 'ajuste')->count(), PalletSalida::count()]);
    }

    public function test_la_etiqueta_vale_aunque_despues_cambie_la_medida_del_pallet(): void
    {
        $m = $this->armar(2);
        $this->producto->update(['cajones_por_pallet' => 30]);

        $this->get(route('sistema.produccion.etiquetas', $m))->assertSee("Pallet {$m->id}-2")->assertSee('24 cajones');
        $this->get(route('sistema.escaneo.index', ['codigo' => "{$m->id}-2"]))->assertInertia(fn (Assert $page) => $page->where('pallet.restante', 24));
    }

    public function test_cada_uno_escanea_hasta_donde_le_deja_su_rol(): void
    {
        $m = $this->armar(1);
        $pedido = $this->pedido(24);
        $this->post(route('sistema.escaneo.pedido'), ['codigo' => "{$m->id}-1", 'pedido' => $pedido->id]);
        $salida = PalletSalida::sole();
        $sumar = ['codigo' => "{$m->id}-1", 'pedido' => $pedido->id];
        $sacar = ['codigo' => "{$m->id}-1", 'cajones' => 1, 'motivo' => 'x'];

        $this->actingAs($this->usuario(['stock' => 'editar', 'pedidos' => 'editar']))->get(route('sistema.escaneo.index'))->assertForbidden();

        // Solo consulta: ve a qué pedido fue, pero sin permiso de Pedidos no ve el cliente.
        $this->actingAs($this->usuario(['escaneo' => 'ver']));
        $this->get(route('sistema.escaneo.index', $sumar))->assertInertia(fn (Assert $page) => $page
            ->where('pallet.salidas.0.pedido', $pedido->id)->where('pallet.salidas.0.cliente', null)->where('pedido', null)->has('pedidos', 0));
        $this->post(route('sistema.escaneo.pedido'), $sumar)->assertForbidden();

        $this->actingAs($this->usuario(['escaneo' => 'editar']));
        $this->post(route('sistema.escaneo.pedido'), $sumar)->assertForbidden();
        $this->post(route('sistema.escaneo.stock'), $sacar)->assertForbidden();
        $this->delete(route('sistema.escaneo.destroy', $salida))->assertForbidden();

        $this->actingAs($this->usuario(['escaneo' => 'editar', 'pedidos' => 'ver']))->delete(route('sistema.escaneo.destroy', $salida))->assertRedirect();
        $this->assertSame(0, PalletSalida::count());
    }

    public function test_los_roles_que_ya_existian_arrancan_con_un_permiso_acorde(): void
    {
        $crear = function (string $pedidos, string $stock) {
            $permisos = Role::plano(Sistema::Avicola, ['pedidos' => $pedidos, 'stock' => $stock]);
            unset($permisos['avicola']['escaneo'], $permisos['recyclamen']['escaneo']);

            return Role::create(['nombre' => "{$pedidos} {$stock}", 'permisos' => $permisos]);
        };
        $casos = [['editar', 'ver', 'editar'], ['ver', 'editar', 'editar'], ['ninguno', 'editar', 'ver'], ['ninguno', 'ver', 'ver'], ['ninguno', 'ninguno', 'ninguno']];
        $roles = array_map(fn ($c) => $crear($c[0], $c[1]), $casos);

        // Ida y vuelta de la migración, como al desplegarla.
        $migracion = require database_path('migrations/2026_12_30_110000_etiqueta_configurable_y_pallets_escaneados.php');
        $migracion->down();
        $migracion->up();

        $this->assertSame(array_column($casos, 2), array_map(fn (Role $r) => $r->fresh()?->nivel('escaneo', Sistema::Avicola), $roles));
    }

    public function test_solo_esta_pagina_puede_usar_la_camara(): void
    {
        $this->get(route('sistema.escaneo.index'))->assertHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()');
    }
}
