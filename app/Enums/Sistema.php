<?php

namespace App\Enums;

use Closure;

/**
 * Cada sistema de Takmago (Avícola, Recyclamen) comparte pantallas, controladores y tablas: lo que cambia es el producto,
 * cómo se cuenta y cuántos depósitos tiene. Acá se define esa diferencia; todo lo demás lee el sistema actual.
 *
 * El sistema actual sale de la URL (/{sistema}/...): ver AppServiceProvider::boot. Los modelos con DelSistema
 * filtran y completan su columna `sistema` con él.
 */
enum Sistema: string
{
    case Avicola = 'avicola';
    case Recyclamen = 'recyclamen';

    /** Comunes a todos los sistemas: los usuarios y los roles son de Takmago. */
    public const GLOBALES = ['usuarios' => 'Usuarios', 'roles' => 'Roles'];

    public function nombre(): string
    {
        return match ($this) {
            self::Avicola => 'Avícola',
            self::Recyclamen => 'Recyclamen',
        };
    }

    /**
     * Secciones con permiso propio, en el orden de la matriz de Roles (incluye las globales).
     *
     * @return array<string, string>
     */
    public function secciones(): array
    {
        $propias = [
            'dashboard' => 'Dashboard',
            'pedidos' => 'Pedidos',
            'hoja_ruta' => 'Hoja de ruta',
            'produccion' => 'Producto terminado',
            'ingreso_insumos' => 'Ingreso insumos',
            'stock' => 'Stock',
            'reporte' => 'Reporte',
        ];
        $config = ['productos' => 'Productos', 'clientes' => 'Clientes'];

        return match ($this) {
            self::Avicola => [...$propias, ...self::GLOBALES, ...$config, 'depositos' => 'Depósitos', 'insumos' => 'Insumos'],
            self::Recyclamen => [...$propias, ...self::GLOBALES, ...$config, 'insumos' => 'Insumos'],
        };
    }

    /** @return array<string, string> */
    public function turnos(): array
    {
        return match ($this) {
            self::Avicola => ['manana' => 'Mañana', 'tarde' => 'Tarde'],
            self::Recyclamen => ['manana' => 'Mañana', 'tarde' => 'Tarde', 'noche' => 'Noche'],
        };
    }

    /** Turno que corresponde a una hora, para proponerlo al cargar producción. */
    public function turnoPorHora(int $hora): string
    {
        return match (true) {
            $hora < 14 => 'manana',
            $hora < 22 || $this === self::Avicola => 'tarde',
            default => 'noche',
        };
    }

    /**
     * Todos los turnos posibles (el de un usuario sirve en cualquier sistema).
     *
     * @return array<string, string>
     */
    public static function todosLosTurnos(): array
    {
        return array_merge(...array_map(fn (self $s) => $s->turnos(), self::cases()));
    }

    /**
     * Cómo se arma el producto: pallet → bulto → unidad, con su nombre en singular y plural.
     * Las cantidades de stock y pedidos se guardan en la unidad de `cuenta` (columna `cajones`).
     *
     * @return array{pallet: array{string, string}, bulto: array{string, string}, unidad: array{string, string}, cuenta: 'bulto'|'unidad', producto: string}
     */
    public function unidades(): array
    {
        return match ($this) {
            // 1 pallet = N cajones · 1 cajón = N maples. Se cuenta en cajones.
            self::Avicola => ['pallet' => ['pallet', 'pallets'], 'bulto' => ['cajón', 'cajones'], 'unidad' => ['maple', 'maples'], 'cuenta' => 'bulto', 'producto' => 'huevos'],
            // 1 pallet = 28 paquetes · 1 paquete = 125 maples (cartones). Se cuenta en unidades: se producen paquetes y sueltos.
            self::Recyclamen => ['pallet' => ['pallet', 'pallets'], 'bulto' => ['paquete', 'paquetes'], 'unidad' => ['unidad', 'unidades'], 'cuenta' => 'unidad', 'producto' => 'maples'],
        };
    }

    /**
     * Pallets de tamaño fijo, en unidades, que se cargan en Producto terminado (Recyclamen arma de 3.500 y de 4.000).
     *
     * @return list<int>
     */
    public function palletsDeUnidades(): array
    {
        return $this === self::Recyclamen ? [3500, 4000] : [];
    }

    /** "cajones" o "unidades": en qué se guardan las cantidades. */
    public function unidadDeConteo(): string
    {
        $u = $this->unidades();

        return $u[$u['cuenta']][1];
    }

    /** Avícola tiene varios depósitos; Recyclamen produce y despacha desde uno solo. */
    public function multiDeposito(): bool
    {
        return $this === self::Avicola;
    }

    /**
     * Cuándo se descuentan solos los insumos que tienen el descuento automático: Recyclamen al cargar la
     * producción (se gastan al fabricar el maple) y Avícola al cargar el pedido (se gastan al armarlo).
     *
     * @return 'produccion'|'pedido'
     */
    public function descuentaInsumosAl(): string
    {
        return $this === self::Recyclamen ? 'produccion' : 'pedido';
    }

    /** Días que dura un lote desde que entra al stock (Avícola). */
    public const DIAS_VENCIMIENTO = 4;

    /** El huevo vence: los pedidos llevan vencimiento y el dashboard avisa qué lleva días en stock. El maple no. */
    public function vencimientos(): bool
    {
        return $this === self::Avicola;
    }

    /** @return array<string, string> clave => etiqueta. En Recyclamen la categoría es el color del maple. */
    public function categoriasProducto(): array
    {
        return match ($this) {
            self::Avicola => ['blanco' => 'Blanco', 'color' => 'Color', 'estuche' => 'Estuche', 'descarte' => 'Descarte'],
            self::Recyclamen => ['violeta' => 'Violeta', 'verde' => 'Verde', 'rosa' => 'Rosa', 'natural' => 'Natural'],
        };
    }

    /** @return list<string> Medidas de maple (Recyclamen): agrupan productos e insumos. */
    public function medidas(): array
    {
        return $this === self::Recyclamen ? ['R17', 'R13'] : [];
    }

    /** @return list<string> */
    public function categoriasInsumo(): array
    {
        return match ($this) {
            self::Avicola => ['Maples', 'Cajas y estuches', 'Embalaje', 'Tintas y etiquetas', 'Marbetes'],
            self::Recyclamen => ['Tintas', 'Químicos', 'Pallets y bolsas', 'Embalaje', 'Materia prima'],
        };
    }

    /** @return list<string> */
    public function unidadesInsumo(): array
    {
        return match ($this) {
            self::Avicola => ['pallets', 'unidades', 'paquetes', 'cajas'],
            self::Recyclamen => ['litros', 'kilos', 'pallets', 'cajas', 'tachos', 'unidades'],
        };
    }

    /**
     * Lo que ve el frontend del sistema en el que está.
     *
     * @return array<string, mixed>
     */
    public function paraVista(): array
    {
        return [
            'slug' => $this->value,
            'nombre' => $this->nombre(),
            'secciones' => $this->secciones(),
            'turnos' => $this->turnos(),
            'unidades' => $this->unidades(),
            'palletsDeUnidades' => $this->palletsDeUnidades(),
            'multiDeposito' => $this->multiDeposito(),
            'vencimientos' => $this->vencimientos(),
            'categorias' => $this->categoriasProducto(),
            'medidas' => $this->medidas(),
            'descuentaInsumosAl' => $this->descuentaInsumosAl(),
        ];
    }

    public static function actual(): ?self
    {
        return app()->bound(self::class) ? app(self::class) : null;
    }

    public static function fijar(?self $sistema): void
    {
        $sistema ? app()->instance(self::class, $sistema) : app()->forgetInstance(self::class);
    }

    /**
     * Corre algo dentro de este sistema (seeders, comandos, tests) y deja el anterior como estaba.
     *
     * @template T
     *
     * @param  Closure(): T  $accion
     * @return T
     */
    public function usar(Closure $accion): mixed
    {
        $antes = self::actual();
        self::fijar($this);

        try {
            return $accion();
        } finally {
            self::fijar($antes);
        }
    }
}
