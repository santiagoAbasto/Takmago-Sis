/** Avícola: blanco, color, estuche, descarte. Recyclamen: el color del maple. */
export type Categoria =
    | 'blanco'
    | 'color'
    | 'estuche'
    | 'descarte'
    | 'violeta'
    | 'verde'
    | 'rosa'
    | 'natural';
export type Nivel = 'editar' | 'ver' | 'ninguno';
export type Turno = 'manana' | 'tarde' | 'noche';

export type Producto = {
    id: number;
    codigo: string;
    nombre: string;
    descripcion: string | null;
    categoria: Categoria;
    /** Medida del maple en Recyclamen (R17, R13): es lo que muestra el chip. */
    medida?: string | null;
    /** Bultos por pallet: cajones (Avícola) o paquetes (Recyclamen). */
    cajones_por_pallet: number | null;
    /** Unidades por bulto: maples por cajón o por paquete. */
    maples_por_cajon: number | null;
    /** En bultos: por debajo avisa que hay que reponer (null: no avisa). */
    stock_minimo?: number | null;
};

/** Lo que dice el chip del producto: la medida (R17) si tiene, si no el código (B1). */
export function etiquetaProducto(p: Pick<Producto, 'codigo' | 'medida'>) {
    return p.medida ?? p.codigo;
}

export type Deposito = { id: number; nombre: string; tipo: string };
export type Opcion = { id: number; name: string };
export type Tab = { id: number; nombre: string; total: number };
export type Cantidad = { producto_id: number; cajones: number };

export type Cliente = {
    id: number;
    nombre: string;
    tipo: string | null;
    direccion: string | null;
    localidad: string | null;
    provincia: string | null;
    horario_desde: string | null;
    horario_hasta: string | null;
    lat: number | null;
    lng: number | null;
};

export type Paginado<T> = {
    data: T[];
    current_page: number;
    last_page: number;
    total: number;
    from: number | null;
    to: number | null;
    prev_page_url: string | null;
    next_page_url: string | null;
};

/** Un total en cajones expresado como pallets enteros + cajones sueltos. */
export function desglose(cajones: number, porPallet: number | null) {
    if (!porPallet) {
        return { pallets: 0, cajones };
    }

    return {
        pallets: Math.trunc(cajones / porPallet),
        cajones: cajones % porPallet,
    };
}

/** Suma cantidades de distintos productos: cada uno se arma en pallets con su propia medida. */
export function resumen(items: Cantidad[], productos: Producto[]) {
    const porId = new Map(productos.map((p) => [p.id, p]));

    return items.reduce(
        (acc, item) => {
            const d = desglose(
                Number(item.cajones),
                porId.get(item.producto_id)?.cajones_por_pallet ?? null,
            );

            return {
                pallets: acc.pallets + d.pallets,
                cajones: acc.cajones + d.cajones,
                total: acc.total + Number(item.cajones),
            };
        },
        { pallets: 0, cajones: 0, total: 0 },
    );
}

export function plural(n: number, uno: string, varios: string) {
    return `${fmt(n)} ${Math.abs(n) === 1 ? uno : varios}`;
}

/** "14 pallets y 44 cajones", omitiendo la parte en cero. */
export function palletsYCajones(r: { pallets: number; cajones: number }) {
    const partes = [
        r.pallets ? plural(r.pallets, 'pallet', 'pallets') : null,
        r.cajones || !r.pallets ? plural(r.cajones, 'cajón', 'cajones') : null,
    ].filter(Boolean);

    return partes.join(' y ');
}

const numero = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });

export function fmt(n: number) {
    return numero.format(n);
}

/** Zona horaria del negocio (la misma que config/app.php): fechas y horas se ven igual desde cualquier país. */
export const ZONA = 'America/Argentina/Buenos_Aires';

const partesZona = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
});

/** "YYYY-MM-DD HH:mm" en la zona del negocio, de un ISO del servidor (o de ahora). */
export function fechaHoraLocal(iso?: string | null) {
    const p = Object.fromEntries(
        partesZona
            .formatToParts(iso ? new Date(iso) : new Date())
            .map((x) => [x.type, x.value]),
    );

    return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

/** Fechas 'YYYY-MM-DD' (o el día, en la zona del negocio, de un ISO con hora) sin corrimiento. */
export function aFecha(valor: string) {
    const dia = valor.length > 10 ? fechaHoraLocal(valor) : valor;
    const [a, m, d] = dia.slice(0, 10).split('-').map(Number);

    return new Date(a, m - 1, d);
}

export function fecha(valor: string) {
    return aFecha(valor).toLocaleDateString('es-AR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    });
}

export function fechaCorta(valor: string) {
    return aFecha(valor).toLocaleDateString('es-AR', {
        day: '2-digit',
        month: '2-digit',
    });
}

export function hora(valor: string) {
    return fechaHoraLocal(valor).slice(11, 16);
}

export function diaSemana(valor: string) {
    const dia = aFecha(valor).toLocaleDateString('es-AR', { weekday: 'long' });

    return dia.charAt(0).toUpperCase() + dia.slice(1);
}

export function hoyISO() {
    return fechaHoraLocal().slice(0, 10);
}

export function diasDesde(valor: string) {
    return Math.round(
        (aFecha(hoyISO()).getTime() - aFecha(valor).getTime()) / 86_400_000,
    );
}

/** "Hoy, 09:45" · "Ayer, 16:30" · "03/11/2026". */
export function cuando(valorISO: string) {
    const dias = diasDesde(fechaHoraLocal(valorISO).slice(0, 10));

    if (dias === 0) {
        return `Hoy, ${hora(valorISO)}`;
    }

    if (dias === 1) {
        return `Ayer, ${hora(valorISO)}`;
    }

    return fecha(valorISO);
}

export function numeroPedido(id: number) {
    return `#${String(id).padStart(4, '0')}`;
}

/** "Martín Gómez" → MG · "Coto" → CO (una sola palabra: sus dos primeras letras). */
export function iniciales(nombre: string) {
    const palabras = nombre
        .replace(/[^\p{L}\s]/gu, '')
        .split(/\s+/)
        .filter(Boolean);
    const sigla =
        palabras.length === 1
            ? palabras[0].slice(0, 2)
            : palabras
                  .slice(0, 2)
                  .map((p) => p[0])
                  .join('');

    return sigla.toUpperCase();
}

export function horario(desde: string | null, hasta: string | null) {
    return desde && hasta
        ? `${desde.slice(0, 5)} – ${hasta.slice(0, 5)} hs`
        : '—';
}

export const TURNOS: Record<Turno, string> = {
    manana: 'Mañana',
    tarde: 'Tarde',
    noche: 'Noche',
};

/** Colores de chip por categoría de producto (fondo, texto). */
export const COLOR_CATEGORIA: Record<Categoria, string> = {
    blanco: 'bg-gris text-grafito',
    color: 'bg-amber-100 text-amber-700',
    estuche: 'bg-blue-100 text-blue-700',
    descarte: 'bg-red-100 text-red-700',
    // Recyclamen: "Código chip" del Figma según el color del maple.
    violeta: 'bg-violet-100 text-violet-700',
    verde: 'bg-verde-50 text-verde',
    rosa: 'bg-red-100 text-red-700',
    natural: 'bg-gris text-tinta-2',
};

/** Colores de los badges "Badge estado pedido" del Figma. */
export const COLOR_ESTADO: Record<string, string> = {
    pendiente: 'bg-amber-100 text-amber-700',
    en_preparacion: 'bg-blue-100 text-blue-700',
    para_despachar: 'bg-teal-100 text-teal-700',
    en_camino: 'bg-violet-100 text-violet-700',
    entregado: 'bg-verde-50 text-verde',
    cancelado: 'bg-red-100 text-red-700',
};

/** "Badge rol" del Figma; los roles nuevos toman el gris. */
export const COLOR_ROL: Record<string, string> = {
    Administrador: 'bg-verde-50 text-verde',
    Vendedor: 'bg-blue-100 text-blue-700',
    Operario: 'bg-amber-100 text-amber-700',
    Encargado: 'bg-violet-100 text-violet-700',
    Supervisor: 'bg-teal-100 text-teal-700',
    'Jefe de depósito': 'bg-teal-100 text-teal-700',
    Chofer: 'bg-red-100 text-red-700',
    'Chofer Recyclamen': 'bg-red-100 text-red-700',
};

/** "Badge cliente" del Figma, por tipo de cliente. */
export const COLOR_TIPO_CLIENTE: Record<string, string> = {
    Supermercado: 'bg-blue-100 text-blue-700',
    Delivery: 'bg-red-100 text-red-700',
    Mayorista: 'bg-verde-50 text-verde',
    Comercio: 'bg-amber-100 text-amber-700',
    'Venta directa': 'bg-gris text-grafito',
};

export const COLOR_TURNO: Record<Turno, string> = {
    manana: 'bg-amber-100 text-amber-700',
    tarde: 'bg-blue-100 text-blue-700',
    noche: 'bg-violet-100 text-violet-700',
};

/** "Jueves 5 de noviembre de 2026". */
export function fechaLarga(valor: string) {
    const texto = aFecha(valor)
        .toLocaleDateString('es-AR', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
        })
        .replace(',', '');

    return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export function sumarDias(valor: string, dias: number) {
    const d = aFecha(valor);
    d.setDate(d.getDate() + dias);

    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function porcentaje(parte: number, total: number) {
    return total
        ? `${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format((parte / total) * 100)} %`
        : '—';
}
