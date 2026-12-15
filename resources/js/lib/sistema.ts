import { usePage } from '@inertiajs/react';
import type { Producto } from '@/lib/takmago';
import { fmt } from '@/lib/takmago';

/**
 * El sistema en el que se está (Avícola, Recyclamen): lo comparte el servidor (App\Enums\Sistema::paraVista).
 * Las pantallas son las mismas; cambia cómo se arma y se cuenta el producto, los turnos y si hay varios depósitos.
 */
export type Sistema = {
    slug: 'avicola' | 'recyclamen';
    nombre: string;
    secciones: Record<string, string>;
    turnos: Record<string, string>;
    unidades: {
        /** [singular, plural] */
        pallet: [string, string];
        /** Cajón (Avícola) o paquete (Recyclamen). */
        bulto: [string, string];
        /** Maple (Avícola) o unidad (Recyclamen). */
        unidad: [string, string];
        /** En qué se guardan las cantidades (la columna `cajones`): bultos en Avícola, unidades en Recyclamen. */
        cuenta: 'bulto' | 'unidad';
        /** Qué se produce: huevos o maples. */
        producto: string;
    };
    /** Pallets de tamaño fijo, en unidades, que se cargan en Producto terminado (Recyclamen: 3500 y 4000). */
    palletsDeUnidades: number[];
    multiDeposito: boolean;
    vencimientos: boolean;
    categorias: Record<string, string>;
    medidas: string[];
    /** Cuándo se descuentan solos los insumos con descuento automático. */
    descuentaInsumosAl: 'produccion' | 'pedido';
};

export function useSistema(): Sistema {
    const { sistema } = usePage().props;

    if (!sistema) {
        throw new Error(
            'Esta pantalla corre dentro de un sistema (/{sistema}/...).',
        );
    }

    return sistema;
}

type Medidas = Pick<Producto, 'cajones_por_pallet' | 'maples_por_cajon'>;

/** Una cantidad guardada (en la unidad de conteo) partida en pallets + bultos + unidades sueltas. */
export type Partes = { pallets: number; bultos: number; unidades: number };

/** Cuántas unidades de conteo tiene un bulto y un pallet de este producto. */
function factores(s: Sistema, p: Medidas | undefined) {
    const bulto = s.unidades.cuenta === 'unidad' ? p?.maples_por_cajon || 0 : 1;

    return { bulto, pallet: bulto * (p?.cajones_por_pallet || 0) };
}

/**
 * 2 pallets + 3 bultos + 10 sueltas. Con negativos parte el valor absoluto y devuelve las partes en negativo.
 * Sin medidas cargadas todo queda en la unidad de conteo.
 */
export function partir(s: Sistema, total: number, p?: Medidas): Partes {
    const signo = total < 0 ? -1 : 1;
    let resto = Math.abs(Number(total));
    const f = factores(s, p);
    const pallets = f.pallet ? Math.trunc(resto / f.pallet) : 0;
    resto -= pallets * f.pallet;
    const bultos =
        s.unidades.cuenta === 'bulto'
            ? resto
            : f.bulto
              ? Math.trunc(resto / f.bulto)
              : 0;
    const unidades =
        s.unidades.cuenta === 'bulto' ? 0 : resto - bultos * f.bulto;

    return {
        pallets: signo * pallets,
        bultos: signo * bultos,
        unidades: signo * unidades,
    };
}

/** Lo contrario de partir: pallets + bultos + sueltas llevados a la unidad de conteo. */
export function juntar(s: Sistema, partes: Partial<Partes>, p?: Medidas) {
    const f = factores(s, p);

    return (
        (partes.pallets || 0) * f.pallet +
        (partes.bultos || 0) * f.bulto +
        (s.unidades.cuenta === 'unidad' ? partes.unidades || 0 : 0)
    );
}

/**
 * La misma cantidad vista en cada unidad (columnas "Pallets · Paquetes · Unidades" de Recyclamen):
 * pallets enteros, bultos enteros y el total en unidades.
 */
export function equivalencias(s: Sistema, total: number, p?: Medidas) {
    const f = factores(s, p);
    const unidadesPorBulto = p?.maples_por_cajon || 0;

    return {
        pallets: f.pallet ? Math.trunc(total / f.pallet) : 0,
        bultos: f.bulto ? Math.trunc(total / f.bulto) : 0,
        unidades:
            s.unidades.cuenta === 'unidad' ? total : total * unidadesPorBulto,
    };
}

/** Total en la unidad más chica (maples): cajones × maples por cajón, o las unidades tal cual. */
export function enUnidades(s: Sistema, total: number, p?: Medidas) {
    return s.unidades.cuenta === 'unidad'
        ? total
        : total * (p?.maples_por_cajon || 0);
}

/** Total en bultos (cajones o paquetes), con decimales si hay sueltas. */
export function enBultos(s: Sistema, total: number, p?: Medidas) {
    const f = factores(s, p);

    return f.bulto ? total / f.bulto : 0;
}

export function nombre(
    s: Sistema,
    que: 'pallet' | 'bulto' | 'unidad',
    n: number,
) {
    const [uno, varios] = s.unidades[que];

    return Math.abs(n) === 1 ? uno : varios;
}

/** "3 paquetes", "1 cajón". */
export function cantidad(
    s: Sistema,
    que: 'pallet' | 'bulto' | 'unidad',
    n: number,
) {
    return `${fmt(n)} ${nombre(s, que, n)}`;
}

/**
 * Texto corto de una cantidad, omitiendo las partes en cero:
 * Avícola "14 pallets y 44 cajones"; Recyclamen "2 paquetes y 14 unidades" (sin pallets, como en la hoja de ruta)
 * o, con `pallets`, "1 pallet, 3 paquetes y 14 unidades".
 */
export function texto(
    s: Sistema,
    total: number,
    p?: Medidas,
    { pallets = s.unidades.cuenta === 'bulto' } = {},
) {
    const partes = partir(s, total, p);

    if (!pallets) {
        partes.bultos += partes.pallets * (p?.cajones_por_pallet || 0);
        partes.pallets = 0;
    }

    return unir(s, partes);
}

/** Las partes de una cantidad en texto ("2 pallets, 3 paquetes y 14 unidades"). */
export function unir(s: Sistema, partes: Partes) {
    const lista = [
        partes.pallets ? cantidad(s, 'pallet', partes.pallets) : null,
        partes.bultos ? cantidad(s, 'bulto', partes.bultos) : null,
        partes.unidades ? cantidad(s, 'unidad', partes.unidades) : null,
    ].filter((x): x is string => x !== null);

    if (lista.length === 0) {
        return cantidad(
            s,
            s.unidades.cuenta === 'bulto' ? 'bulto' : 'unidad',
            0,
        );
    }

    return lista.length === 1
        ? lista[0]
        : `${lista.slice(0, -1).join(', ')} y ${lista.at(-1)}`;
}

/**
 * Suma cantidades de varios productos, cada uno partido con sus medidas.
 * Útil para totales de un pedido o una hoja ("14 paquetes y 44 unidades").
 */
export function sumar(
    s: Sistema,
    items: { producto_id: number; cajones: number }[],
    productos: Producto[],
    { pallets = s.unidades.cuenta === 'bulto' } = {},
) {
    const porId = new Map(productos.map((p) => [p.id, p]));

    return items.reduce<Partes & { total: number }>(
        (acc, item) => {
            const p = porId.get(item.producto_id);
            const partes = partir(s, Number(item.cajones), p);

            if (!pallets) {
                partes.bultos += partes.pallets * (p?.cajones_por_pallet || 0);
                partes.pallets = 0;
            }

            return {
                pallets: acc.pallets + partes.pallets,
                bultos: acc.bultos + partes.bultos,
                unidades: acc.unidades + partes.unidades,
                total: acc.total + Number(item.cajones),
            };
        },
        { pallets: 0, bultos: 0, unidades: 0, total: 0 },
    );
}

/** "1/4", "1/2", "3/4" y "1,5": así se cargan los insumos en la planilla de Recyclamen. */
export function fraccion(n: number) {
    const entero = Math.trunc(n);
    const resto = Math.round((n - entero) * 100) / 100;
    const fracciones: Record<number, string> = {
        0.25: '1/4',
        0.5: '1/2',
        0.75: '3/4',
    };

    if (entero === 0 && fracciones[resto]) {
        return fracciones[resto];
    }

    return fmt(n);
}

/** Cantidad de insumo con su unidad: "1/4 pallet", "1,5 tachos", "1 caja". */
export function cantidadInsumo(n: number, unidad: string) {
    const singular: Record<string, string> = {
        pallets: 'pallet',
        litros: 'litro',
        kilos: 'kilo',
        cajas: 'caja',
        tachos: 'tacho',
        unidades: 'unidad',
        paquetes: 'paquete',
    };

    return `${fraccion(n)} ${n <= 1 ? (singular[unidad] ?? unidad) : unidad}`;
}

/** Lee "1/4", "1 1/2", "3,5" o "3.5" como número (Stock de insumos de Recyclamen). */
export function leerCantidad(valor: string): number | null {
    const limpio = valor.trim().replace(',', '.');

    if (limpio === '') {
        return null;
    }

    const mixto = limpio.match(/^(\d+)\s+(\d+)\/(\d+)$/);

    if (mixto) {
        return Number(mixto[1]) + Number(mixto[2]) / Number(mixto[3]);
    }

    const fraccionSimple = limpio.match(/^(\d+)\/(\d+)$/);

    if (fraccionSimple) {
        return Number(fraccionSimple[1]) / Number(fraccionSimple[2]);
    }

    const n = Number(limpio);

    return Number.isFinite(n) ? n : null;
}
