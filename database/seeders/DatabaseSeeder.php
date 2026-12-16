<?php

namespace Database\Seeders;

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
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Datos de ejemplo tomados del Figma (y de las planillas que usan hoy). Contraseña de todos los usuarios: "password".
 * Usuarios y roles son de Takmago; cada sistema (Avícola, Recyclamen) tiene sus productos, depósitos, clientes y movimientos.
 */
class DatabaseSeeder extends Seeder
{
    /** @var list<array{string, string, string, string, string, string, float, float}> nombre, tipo, dirección, localidad, abre, cierra, lat, lng */
    private const CLIENTES = [
        ['Coto', 'Cadena de supermercados', 'Av. Vergara 2150', 'Hurlingham', '07:00', '21:00', -34.5886, -58.6392],
        ['Rappi', 'Aplicación de delivery', 'Av. Victorica 1340', 'Moreno', '08:00', '23:00', -34.6466, -58.7896],
        ['Abastecedor', 'Distribuidor mayorista', 'Av. del Valle 3420', 'Olavarría', '06:00', '14:00', -36.8927, -60.3225],
        ['Av. Brandsen', 'Comercio en Av. Brandsen', 'Av. Brandsen 845', 'Tapalqué', '08:30', '18:00', -36.3570, -60.0240],
        ['Ventas comercio', 'Venta directa en el local', 'Ruta 8 km 52', 'Pilar', '09:00', '19:00', -34.4587, -58.9142],
    ];

    private const CAMIONES = ['AE297BX', 'AC114KD', 'AF552LM'];

    public function run(): void
    {
        mt_srand(2026);
        $hoy = Carbon::today();

        // Los permisos se escriben planos y valen igual en cada sistema que tenga esa sección.
        $secciones = array_merge(...array_map(fn (Sistema $s) => $s->secciones(), Sistema::cases()));
        $todo = fn (string $nivel) => array_fill_keys(array_keys($secciones), $nivel);
        $en = function (array $plano, Sistema ...$sistemas) {
            $permisos = Role::todo('ninguno');
            foreach ($sistemas ?: Sistema::cases() as $sistema) {
                $permisos = Role::plano($sistema, $plano, $permisos);
            }

            return $permisos;
        };
        $chofer = [...$todo('ninguno'), 'hoja_ruta' => 'editar'];

        // Cada rol es de un sistema y no se mezclan (el Administrador, de todos): el de Recyclamen lleva el nombre del sistema.
        $porSistema = [
            'Encargado' => [[...$todo('editar'), 'usuarios' => 'ver', 'roles' => 'ninguno'], false],
            'Vendedor' => [[...$todo('ninguno'), 'dashboard' => 'ver', 'pedidos' => 'editar', 'hoja_ruta' => 'editar', 'stock' => 'ver', 'reporte' => 'ver', 'clientes' => 'editar', 'productos' => 'ver'], false],
            'Operario' => [[...$todo('ninguno'), 'produccion' => 'editar', 'ingreso_insumos' => 'editar', 'stock' => 'ver'], false],
            'Jefe de depósito' => [[...$todo('ver'), 'produccion' => 'editar', 'ingreso_insumos' => 'editar', 'stock' => 'editar', 'hoja_ruta' => 'editar', 'usuarios' => 'ninguno', 'roles' => 'ninguno'], false],
            'Chofer' => [$chofer, true],
        ];
        $roles = collect(['Administrador' => Role::create(['nombre' => 'Administrador', 'permisos' => $en($todo('editar'))])]);
        foreach (Sistema::cases() as $sistema) {
            foreach ($porSistema as $nombre => [$plano, $esChofer]) {
                $nombre .= $sistema === Sistema::Avicola ? '' : ' '.$sistema->nombre();
                $roles[$nombre] = Role::create(['nombre' => $nombre, 'sistema' => $sistema, 'permisos' => $en($plano, $sistema), 'es_chofer' => $esChofer]);
            }
        }

        Sistema::Avicola->usar(fn () => $this->avicola($roles, $hoy));
        Sistema::Recyclamen->usar(fn () => $this->recyclamen($roles, $hoy));
    }

    /** @param Collection<string, Role> $roles */
    private function avicola(Collection $roles, Carbon $hoy): void
    {

        $dep = collect([
            ['Cyclamen', 'productivo', 'Ruta 5 km 108', 'Mercedes', -34.6515, -59.4307],
            ['La Taba', 'productivo', 'Ruta 7 km 72', 'Luján', -34.5703, -59.1050],
            ['La Zeta', 'venta', 'Av. Libertador 1200', 'Moreno', -34.6340, -58.7900],
        ])->mapWithKeys(fn ($d) => [$d[0] => Deposito::create(['nombre' => $d[0], 'tipo' => $d[1], 'direccion' => $d[2], 'localidad' => $d[3], 'lat' => $d[4], 'lng' => $d[5]])]);

        $usuario = fn (string $nombre, string $email, string $rol, ?string $deposito = null, ?string $turno = null, bool $activo = true) => User::create([
            'name' => $nombre, 'email' => $email, 'password' => 'password', 'email_verified_at' => now(),
            'role_id' => $roles[$rol]->id, 'deposito_id' => $deposito ? $dep[$deposito]->id : null,
            'turno' => $turno, 'activo' => $activo, 'ultimo_acceso_at' => $activo ? now()->subMinutes(mt_rand(5, 600)) : $hoy->copy()->subDays(55),
        ]);

        $admin = $usuario('Martín Gómez', 'martin@takmago.com.ar', 'Administrador');
        $vendedores = collect([
            $usuario('Lucía Fernández', 'lucia@takmago.com.ar', 'Vendedor', 'Cyclamen'),
            $usuario('Pablo Romero', 'pablo@takmago.com.ar', 'Vendedor', 'La Taba'),
            $usuario('Andrea Molina', 'andrea@takmago.com.ar', 'Vendedor', 'La Zeta'),
        ]);
        $operarios = collect([
            $usuario('Sergio Díaz', 'sergio@takmago.com.ar', 'Operario', 'Cyclamen', 'manana'),
            $usuario('Carlos Acosta', 'carlos@takmago.com.ar', 'Operario', 'La Taba', 'manana'),
            $usuario('Jorge Benítez', 'jorge@takmago.com.ar', 'Operario', 'Cyclamen', 'tarde'),
        ]);
        $usuario('Ramón Suárez', 'ramon@takmago.com.ar', 'Operario', 'La Taba', 'tarde', false);
        $choferes = collect(['Juan Pérez', 'Carlos Díaz', 'Miguel Soto', 'Rubén Ortiz', 'Diego Vega', 'Tomás Ruiz'])
            ->map(fn ($n) => $usuario($n, strtolower(Str::before(Str::ascii($n), ' ')).'.chofer@takmago.com.ar', 'Chofer'));

        $productos = collect([
            ['B1', 'Blanco 1', 'Huevo blanco', 'blanco', 24, 12], ['B2', 'Blanco 2', 'Huevo blanco', 'blanco', 30, 12],
            ['B3', 'Blanco 3', 'Huevo blanco', 'blanco', 30, 12], ['B4', 'Blanco 4', 'Huevo blanco', 'blanco', 30, 12],
            ['SB', 'Super blanco', 'Huevo blanco', 'blanco', 24, 12],
            ['C1', 'Color 1', 'Huevo color', 'color', 24, 12], ['C2', 'Color 2', 'Huevo color', 'color', 30, 12],
            ['C3', 'Color 3', 'Huevo color', 'color', 30, 12], ['SC', 'Super color', 'Huevo color', 'color', 24, 12],
            ['EBL', 'Estuche blanco (LT)', 'Estuche de huevo blanco', 'estuche', 25, 12], ['EB3', 'Estuche B3', 'Estuche de huevo blanco', 'estuche', 25, 12],
            ['EC', 'Estuche color', 'Estuche de huevo color', 'estuche', 25, 12],
            ['SU', 'Sucio', 'Huevo con suciedad en la cáscara', 'descarte', null, null], ['CA', 'Cachado', 'Huevo con la cáscara fisurada', 'descarte', null, null],
            ['DY', 'Doble yema', 'Doble yema', 'descarte', null, 12],
        ])->map(fn ($p, $i) => Producto::create(['codigo' => $p[0], 'nombre' => $p[1], 'descripcion' => $p[2], 'categoria' => $p[3], 'cajones_por_pallet' => $p[4], 'maples_por_cajon' => $p[5], 'orden' => $i + 1]));

        $clientes = $this->clientes();

        // Producción de los últimos 9 días en los depósitos productivos.
        foreach (range(9, 0) as $diasAtras) {
            $dia = $hoy->copy()->subDays($diasAtras);
            foreach ($productos->random(7) as $producto) {
                $turno = mt_rand(0, 1) ? 'manana' : 'tarde';
                $deposito = mt_rand(0, 2) ? $dep['Cyclamen'] : $dep['La Taba'];
                $hora = $turno === 'manana' ? mt_rand(6, 12) : mt_rand(14, 18);
                StockMovimiento::create([
                    'producto_id' => $producto->id, 'deposito_id' => $deposito->id, 'fecha_produccion' => $dia,
                    'cajones' => ($producto->cajones_por_pallet ?? 0) * mt_rand(1, 5) + mt_rand(0, 20) ?: 12,
                    'tipo' => 'produccion', 'turno' => $turno,
                    'user_id' => $operarios->random()->id,
                    'created_at' => $dia->copy()->setTime($hora, mt_rand(0, 59)),
                ]);
            }
        }

        // Pedidos de la última semana y de mañana.
        $camiones = self::CAMIONES;
        foreach (range(1, 24) as $n) {
            $diasAtras = mt_rand(-1, 6);
            $fecha = $hoy->copy()->subDays($diasAtras)->setTime(mt_rand(8, 17), mt_rand(0, 59));
            $entrega = $fecha->copy()->addDay()->startOfDay();
            $estado = match (true) {
                $entrega->isFuture() && $n % 3 === 0 => 'pendiente',
                $entrega->isFuture() && $n % 3 === 1 => 'en_preparacion',
                $entrega->isFuture() => 'para_despachar',
                $n % 9 === 0 => 'cancelado',
                default => 'entregado',
            };
            $pedido = Pedido::create([
                'fecha' => $fecha, 'fecha_entrega' => $entrega, 'cliente_id' => $clientes->random()->id,
                'vendedor_id' => $vendedores->random()->id, 'chofer_id' => $choferes->random()->id,
                'camion' => $camiones[array_rand($camiones)], 'estado' => $estado, 'created_by' => $admin->id,
                'created_at' => $fecha,
            ]);
            $pedido->items()->createMany($productos->random(mt_rand(1, 4))->map(fn ($p) => [
                'producto_id' => $p->id,
                'deposito_id' => mt_rand(0, 2) ? $dep['Cyclamen']->id : $dep['La Taba']->id,
                'cajones' => intdiv(($p->cajones_por_pallet ?? 12) * mt_rand(1, 3), mt_rand(1, 2)),
                'vencimiento' => $entrega->copy()->addDays(35),
            ])->all());
            try {
                $pedido->syncStock($admin->id);
            } catch (ValidationException) {
                // Con datos al azar puede no alcanzar el stock: ese pedido queda cancelado, como en la vida real.
                $pedido->update(['estado' => 'cancelado']);
            }
        }

        $insumos = collect([
            ['R17VI', 'R17 violeta', 'Maple R17 · color violeta', 'Maples', 'pallets', 2.5], ['R17VE', 'R17 verde', 'Maple R17 · color verde', 'Maples', 'pallets', 8],
            ['R13VI', 'R13 violeta', 'Maple R13 · color violeta', 'Maples', 'pallets', 6], ['R13VE', 'R13 verde', 'Maple R13 · color verde', 'Maples', 'pallets', 11],
            ['ELT', 'Estuche La Taba', 'Estuche para La Taba', 'Cajas y estuches', 'pallets', 15], ['C3632', 'Caja 36×32', 'Caja de cartón 36 × 32', 'Cajas y estuches', 'pallets', 6],
            ['C4030', 'Caja 40×30', 'Caja de cartón 40 × 30', 'Cajas y estuches', 'pallets', 1], ['C4032', 'Caja 40×32', 'Caja de cartón 40 × 32', 'Cajas y estuches', 'pallets', 2],
            ['EBR', 'Estuche Brandsen', 'Estuche para Brandsen', 'Cajas y estuches', 'pallets', 4], ['CBR', 'Caja Brandsen', 'Caja para Brandsen', 'Cajas y estuches', 'paquetes', 23],
            ['CAR', 'Cartón', 'Separador de cartón', 'Embalaje', 'pallets', 4], ['CHA', 'Chapadur', 'Placa de chapadur', 'Embalaje', 'pallets', 1],
            ['PG', 'Pallet grande', 'Pallet de madera grande', 'Embalaje', 'unidades', 32], ['PCH', 'Pallet chico', 'Pallet de madera chico', 'Embalaje', 'unidades', 32],
            ['T55', 'Termo 55 mm', 'Termocontraíble 55 mm', 'Embalaje', 'pallets', 2], ['T33', 'Termo 33 mm', 'Termocontraíble 33 mm', 'Embalaje', 'pallets', 0.5],
            ['FIL', 'Film stretch', 'Film para envolver pallets', 'Embalaje', 'pallets', 3], ['CIN', 'Cinta para cajas', 'Cinta de embalar', 'Embalaje', 'unidades', null],
            ['TCJ', 'Tinta cajas', 'Tinta para impresión de cajas', 'Tintas y etiquetas', 'unidades', null], ['TES', 'Tinta estuche', 'Tinta para impresión de estuches', 'Tintas y etiquetas', 'unidades', null],
            ['ETQ', 'Etiquetas', 'Etiquetas autoadhesivas', 'Tintas y etiquetas', 'unidades', null], ['CAB', 'Carbónico o etiquetas', 'Carbónico o etiqueta de impresión', 'Tintas y etiquetas', 'unidades', null],
            ['MLTX', 'Marbete La Taba extra grande', 'Marbete La Taba · extra grande', 'Marbetes', 'cajas', 21], ['MLTG', 'Marbete La Taba grande', 'Marbete La Taba · grande', 'Marbetes', 'cajas', 13],
            ['MCYX', 'Marbete CYC extra grande', 'Marbete Cyclamen · extra grande', 'Marbetes', 'cajas', 44], ['MABG', 'Marbete Abastecedor grande', 'Marbete Abastecedor · grande', 'Marbetes', 'cajas', 13],
            ['MCYG', 'Marbete Cyclamen grande', 'Marbete Cyclamen · grande', 'Marbetes', 'cajas', 8],
        ]);
        foreach ($insumos as $i) {
            $insumo = Insumo::create(['codigo' => $i[0], 'nombre' => $i[1], 'descripcion' => $i[2], 'categoria' => $i[3], 'unidad' => $i[4]]);
            if ($i[5] !== null) {
                InsumoMovimiento::create(['insumo_id' => $insumo->id, 'deposito_id' => $dep['Cyclamen']->id, 'cantidad' => $i[5], 'tipo' => 'ingreso', 'user_id' => $admin->id, 'created_at' => $hoy->copy()->subDays(1)->setTime(9, 0)]);
            }
        }
    }

    /**
     * Recyclamen: maples de cartón reciclado. Un solo depósito, que produce y despacha.
     * 1 pallet = 28 paquetes · 1 paquete = 125 maples. El stock se cuenta en unidades (maples).
     *
     * @param  Collection<string, Role>  $roles
     */
    private function recyclamen(Collection $roles, Carbon $hoy): void
    {
        $deposito = Deposito::create(['nombre' => 'Depósito Recyclamen', 'tipo' => 'productivo', 'direccion' => 'Ruta 5 km 108', 'localidad' => 'Mercedes', 'lat' => -34.6515, 'lng' => -59.4307]);

        // El administrador trabaja en los dos sistemas; el resto del personal es de Recyclamen (los roles no se mezclan).
        $admin = User::where('email', 'martin@takmago.com.ar')->firstOrFail();
        $personal = fn (array $nombres, string $rol) => collect($nombres)->map(fn ($n) => User::create([
            'name' => $n, 'email' => strtolower(Str::before(Str::ascii($n), ' ')).'.recyclamen@takmago.com.ar', 'password' => 'password',
            'email_verified_at' => now(), 'role_id' => $roles[$rol]->id, 'deposito_id' => $deposito->id, 'ultimo_acceso_at' => now()->subMinutes(mt_rand(5, 600)),
        ]));
        $vendedores = $personal(['Valeria Paz', 'Hernán Gil'], 'Vendedor Recyclamen');
        $operarios = $personal(['Nicolás Ferreyra', 'Gustavo Medina'], 'Operario Recyclamen');
        $choferes = $personal(['Darío Suárez', 'Marcos Ledesma', 'Fabián Ríos'], 'Chofer Recyclamen');

        $colores = ['violeta' => 'Violeta', 'verde' => 'Verde', 'rosa' => 'Rosa', 'natural' => 'Natural'];
        $productos = collect();
        foreach (['R17', 'R13'] as $medida) {
            foreach ($colores as $color => $nombre) {
                $productos->push(Producto::create([
                    'codigo' => $medida.strtoupper(substr($color, 0, 2)), 'nombre' => "{$medida} {$nombre}", 'descripcion' => "Maple {$medida} · {$color}",
                    'categoria' => $color, 'medida' => $medida, 'cajones_por_pallet' => 28, 'maples_por_cajon' => 125, 'orden' => $productos->count() + 1,
                ]));
            }
        }
        // Lo que más sale: natural y verde en R17 (así se ve en el Figma).
        $peso = fn (Producto $p) => match ($p->codigo) {
            'R17NA' => 9, 'R17VE' => 7, 'R13NA' => 6, 'R17VI' => 5, 'R17RO' => 4, 'R13VE' => 4, 'R13VI' => 3, default => 2,
        };
        $alAzar = fn () => $productos->flatMap(fn (Producto $p) => array_fill(0, $peso($p), $p))->random();

        $clientes = $this->clientes();

        // Producción de los últimos 9 días, en los tres turnos: paquetes enteros y algún resto suelto.
        foreach (range(9, 0) as $diasAtras) {
            $dia = $hoy->copy()->subDays($diasAtras);
            foreach (['manana' => [6, 13], 'tarde' => [14, 21], 'noche' => [22, 23]] as $turno => [$desde, $hasta]) {
                foreach (range(1, mt_rand(2, 4)) as $_) {
                    $producto = $alAzar();
                    StockMovimiento::create([
                        'producto_id' => $producto->id, 'deposito_id' => $deposito->id, 'fecha_produccion' => $dia,
                        'cajones' => $producto->cantidad(0, mt_rand(6, 16), mt_rand(0, 3) ? 0 : mt_rand(10, 120)),
                        'tipo' => 'produccion', 'turno' => $turno, 'user_id' => $operarios->random()->id,
                        'created_at' => $dia->copy()->setTime(mt_rand($desde, $hasta), mt_rand(0, 59)),
                    ]);
                }
            }
        }

        $manana = [];
        foreach (range(1, 30) as $n) {
            $diasAtras = mt_rand(-1, 6);
            $fecha = $hoy->copy()->subDays($diasAtras)->setTime(mt_rand(8, 17), mt_rand(0, 59));
            $entrega = $fecha->copy()->addDay()->startOfDay();
            $estado = match (true) {
                $entrega->isFuture() && $n % 4 === 0 => 'pendiente',
                $entrega->isFuture() && $n % 4 === 1 => 'en_preparacion',
                $entrega->isFuture() => 'para_despachar',
                $n % 11 === 0 => 'cancelado',
                default => 'entregado',
            };
            $pedido = Pedido::create([
                'fecha' => $fecha, 'fecha_entrega' => $entrega, 'cliente_id' => $clientes->random()->id,
                'vendedor_id' => $vendedores->random()->id, 'chofer_id' => $estado === 'pendiente' ? null : $choferes->random()->id,
                'camion' => self::CAMIONES[array_rand(self::CAMIONES)], 'estado' => $estado, 'created_by' => $admin->id, 'created_at' => $fecha,
            ]);
            $pedido->items()->createMany(collect(range(1, mt_rand(1, 3)))->map($alAzar)->unique('id')->map(fn (Producto $p) => [
                'producto_id' => $p->id, 'deposito_id' => $deposito->id,
                'cajones' => $p->cantidad(0, mt_rand(1, 14), mt_rand(0, 2) ? 0 : mt_rand(10, 60)),
            ])->values()->all());
            try {
                $pedido->syncStock($admin->id);
            } catch (ValidationException) {
                $pedido->update(['estado' => 'cancelado']);
            }

            if ($pedido->estado === 'para_despachar' && $entrega->isTomorrow()) {
                $manana[] = $pedido;
            }
        }

        // Una hoja de ruta armada para mañana (el recorrido por calles se calcula al abrirla).
        $paraHoja = collect($manana)->unique('cliente_id')->take(3);
        if ($paraHoja->isNotEmpty()) {
            $hoja = HojaRuta::create(['fecha' => $hoy->copy()->addDay(), 'deposito_id' => $deposito->id, 'chofer_id' => $choferes->first()->id, 'camion' => 'AE297BX', 'created_by' => $admin->id]);
            $paraHoja->values()->each(fn (Pedido $p, $i) => $p->update(['hoja_ruta_id' => $hoja->id, 'orden_ruta' => $i + 1, 'chofer_id' => $hoja->chofer_id, 'camion' => $hoja->camion]));
        }

        // Insumos de la planilla "Materia prima": cantidad cargada y debajo de cuánto avisar.
        $porMedida = fn (string $medida) => $productos->where('medida', $medida)->pluck('id')->all();
        $porColor = fn (string $color) => $productos->where('categoria', $color)->pluck('id')->all();
        // Consumo por pallet producido que pasó Franco (Recyclamen) el 16/12: R13 y R17 igual; los naturales, igual sin tinta.
        $consumo = fn (array $ids, float $porPallet) => array_fill_keys($ids, ['por_pallet' => $porPallet]);
        $todos = $productos->pluck('id')->all();
        $insumos = [
            ['VIO', 'Violeta', 'Tinta violeta', 'Tintas', 'litros', 3600, 500, $consumo($porColor('violeta'), 4.2)],
            ['VER', 'Verde', 'Tinta verde', 'Tintas', 'litros', 2000, 500, $consumo($porColor('verde'), 6.8)],
            ['ROJ', 'Rojo', 'Tinta roja', 'Tintas', 'litros', 500, 300, $consumo($porColor('rosa'), 4.2)],
            ['AKD', 'AKD', 'Encolante AKD', 'Químicos', 'litros', 250, 100, $consumo($todos, 1.4)],
            ['ANT', 'Antiespumante', 'Antiespumante', 'Químicos', 'litros', null, null, $consumo($todos, 1.4)],
            ['ACE', 'Aceite', 'Aceite para la máquina', 'Químicos', 'litros', 100, 40, []],
            ['GRA', 'Grasa', 'Grasa de mantenimiento', 'Químicos', 'tachos', 1.5, 3, []],
            ['PAL', 'Pallets', 'Pallets de madera', 'Pallets y bolsas', 'pallets', 50, 10, $consumo($todos, 1)],
            // Las bolsas se cuentan por unidad (antes por bulto) y falta su stock en unidades. Se usan las grandes, una por
            // paquete; las chicas quedaron de reserva por un error y no se descuentan solas.
            ['B17G', 'Bolsas R17 grandes', 'Bolsas para paquetes R17 · grandes', 'Pallets y bolsas', 'unidades', null, null, $consumo($porMedida('R17'), 28)],
            ['B17C', 'Bolsas R17 chicas', 'Bolsas para paquetes R17 · chicas', 'Pallets y bolsas', 'unidades', null, null, $porMedida('R17')],
            ['B13G', 'Bolsas R13 grandes', 'Bolsas para paquetes R13 · grandes', 'Pallets y bolsas', 'unidades', null, null, $consumo($porMedida('R13'), 28)],
            ['B13C', 'Bolsas R13 chicas', 'Bolsas para paquetes R13 · chicas', 'Pallets y bolsas', 'unidades', null, null, $porMedida('R13')],
            ['CIN', 'Cinta', 'Cinta de embalar', 'Embalaje', 'cajas', 1, 2, []],
            // Cantidad en stock todavía sin datos en la planilla.
            ['CAR', 'Cartón', 'Cartón para reciclar', 'Materia prima', 'kilos', null, null, $consumo($todos, 350)],
        ];
        foreach ($insumos as [$codigo, $nombre, $descripcion, $categoria, $unidad, $cantidad, $minimo, $asociados]) {
            // Con consumo por pallet cargado, se descuenta solo al cargar la producción.
            $automatico = collect($asociados)->contains(fn ($v) => is_array($v));
            $insumo = Insumo::create(['codigo' => $codigo, 'nombre' => $nombre, 'descripcion' => $descripcion, 'categoria' => $categoria, 'unidad' => $unidad, 'stock_minimo' => $minimo, 'descuento_automatico' => $automatico]);
            $insumo->productos()->sync($asociados);
            if ($cantidad !== null) {
                InsumoMovimiento::create(['insumo_id' => $insumo->id, 'deposito_id' => $deposito->id, 'cantidad' => $cantidad, 'tipo' => 'ingreso', 'user_id' => $admin->id, 'created_at' => $hoy->copy()->subDays(mt_rand(1, 6))->setTime(9, 0)]);
            }
        }
    }

    /** @return Collection<int, Cliente> */
    private function clientes(): Collection
    {
        return collect(self::CLIENTES)->map(fn ($c) => Cliente::create([
            'nombre' => $c[0], 'tipo' => $c[1], 'direccion' => $c[2], 'localidad' => $c[3], 'provincia' => 'Buenos Aires',
            'horario_desde' => $c[4], 'horario_hasta' => $c[5], 'lat' => $c[6], 'lng' => $c[7],
        ]));
    }
}
