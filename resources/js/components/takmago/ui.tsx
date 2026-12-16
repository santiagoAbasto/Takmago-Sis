import { Link, router } from '@inertiajs/react';
import type { ComponentProps, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Icono } from '@/components/takmago/icono';
import type { NombreIcono } from '@/components/takmago/icono';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import type { Categoria, Paginado } from '@/lib/takmago';
import { COLOR_CATEGORIA, COLOR_ESTADO, iniciales } from '@/lib/takmago';
import { cn } from '@/lib/utils';
import type { RouteDefinition } from '@/wayfinder';

/* Medidas y colores tomados del archivo de Figma (componentes de la página «Componentes»). */

type BotonProps = ComponentProps<'button'> & {
    variante?: 'primario' | 'secundario' | 'peligro';
    icono?: NombreIcono;
    href?: string;
    /** Enlace a un archivo (exportar): se abre como descarga normal, no como página de Inertia. */
    descarga?: boolean;
};

const BOTON = {
    primario:
        'h-[38px] gap-2 bg-verde pr-[18px] pl-4 text-[14px] leading-[18px] font-semibold text-white hover:bg-[#276f36] disabled:opacity-60',
    secundario:
        'h-[35px] gap-1.5 border border-borde bg-white pr-3.5 pl-3 text-[13px] leading-[17px] font-medium text-grafito hover:bg-cabecera',
    peligro:
        'h-[35px] gap-1.5 border border-borde bg-white pr-3.5 pl-3 text-[13px] leading-[17px] font-medium text-grafito hover:border-red-200 hover:text-red-700',
};

export function Boton({
    variante = 'primario',
    icono,
    href,
    descarga,
    className,
    children,
    ...props
}: BotonProps) {
    const clases = cn(
        'inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg whitespace-nowrap transition-colors',
        BOTON[variante],
        className,
    );
    const contenido = (
        <>
            {icono && (
                <Icono
                    nombre={icono}
                    size={variante === 'primario' ? 18 : 16}
                />
            )}
            {children}
        </>
    );

    if (href && descarga) {
        return (
            <a href={href} className={clases}>
                {contenido}
            </a>
        );
    }

    return href ? (
        <Link href={href} className={clases}>
            {contenido}
        </Link>
    ) : (
        <button type="button" className={clases} {...props}>
            {contenido}
        </button>
    );
}

export function BotonIcono({
    icono,
    label,
    className,
    ...props
}: ComponentProps<'button'> & { icono: NombreIcono; label: string }) {
    return (
        <button
            type="button"
            aria-label={label}
            title={label}
            className={cn(
                'inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-tinta-2 transition-colors hover:bg-cabecera hover:text-tinta disabled:cursor-default disabled:opacity-40',
                className,
            )}
            {...props}
        >
            <Icono nombre={icono} size={18} />
        </button>
    );
}

export function Encabezado({
    titulo,
    bajada,
    acciones,
    migas,
    volver,
    accionesAbajo,
}: {
    titulo: ReactNode;
    bajada?: ReactNode;
    acciones?: ReactNode;
    migas?: { label: string; href?: string }[];
    volver?: string;
    /** En el Figma algunas pantallas alinean las acciones abajo de la fila del título y otras al centro. */
    accionesAbajo?: boolean;
}) {
    return (
        <div className="pt-8">
            {migas && (
                <nav className="mb-3 flex items-center gap-2 text-[13px] leading-[17px] text-tinta-2">
                    {migas.map((m, i) => (
                        <span key={i} className="flex items-center gap-2">
                            {i > 0 && <span className="text-tinta-3">/</span>}
                            {m.href ? (
                                <Link
                                    href={m.href}
                                    className="font-medium hover:text-tinta"
                                >
                                    {m.label}
                                </Link>
                            ) : (
                                <span className="font-medium text-tinta">
                                    {m.label}
                                </span>
                            )}
                        </span>
                    ))}
                </nav>
            )}
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
                <div className="flex min-w-0 items-center gap-4">
                    {volver && (
                        <Link
                            href={volver}
                            aria-label="Volver"
                            className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-linea bg-white text-tinta hover:bg-cabecera"
                        >
                            <Icono nombre="chevron-izquierda" size={20} />
                        </Link>
                    )}
                    <div>
                        <h1 className="text-[24px] leading-8 font-bold text-tinta sm:text-[28px] sm:leading-9">
                            {titulo}
                        </h1>
                        {bajada && (
                            <p
                                className={cn(
                                    'text-[14px] leading-[18px] text-balance text-tinta-2',
                                    migas || volver ? 'mt-0.5' : 'mt-1',
                                )}
                            >
                                {bajada}
                            </p>
                        )}
                    </div>
                </div>
                {acciones && (
                    <div
                        className={cn(
                            'flex flex-wrap items-center gap-3 sm:shrink-0',
                            accionesAbajo && 'self-end',
                        )}
                    >
                        {acciones}
                    </div>
                )}
            </div>
        </div>
    );
}

export type Solapa = {
    label: string;
    total?: number;
    href: string;
    activa: boolean;
};

export function Solapas({
    items,
    className,
}: {
    items: Solapa[];
    className?: string;
}) {
    return (
        <div
            className={cn(
                'mt-6 flex h-9 gap-6 overflow-x-auto overflow-y-hidden border-b border-linea-suave whitespace-nowrap',
                className,
            )}
        >
            {items.map((s) => (
                <Link
                    key={s.label}
                    href={s.href}
                    preserveScroll
                    className={cn(
                        'flex h-[35px] shrink-0 items-start gap-2 border-b-2 px-1 pt-1 text-[14px] leading-[normal] transition-colors',
                        s.activa
                            ? 'border-verde font-semibold text-verde-texto'
                            : 'border-transparent font-medium text-tinta-2 hover:text-tinta',
                    )}
                >
                    {s.label}
                    {s.total !== undefined && (
                        <span
                            className={cn(
                                'rounded-full px-[7px] py-px text-[12px] leading-[normal] font-semibold',
                                s.activa
                                    ? 'bg-verde-50 text-verde-texto'
                                    : 'bg-gris text-tinta-2',
                            )}
                        >
                            {s.total}
                        </span>
                    )}
                </Link>
            ))}
        </div>
    );
}

export function Tarjeta({
    className,
    children,
}: {
    className?: string;
    children: ReactNode;
}) {
    return (
        <section
            className={cn(
                'overflow-hidden rounded-xl border border-linea bg-white',
                className,
            )}
        >
            {children}
        </section>
    );
}

export function TarjetaTitulo({
    titulo,
    bajada,
    acciones,
    sinRelleno,
    accionesArriba,
}: {
    titulo: ReactNode;
    bajada?: ReactNode;
    acciones?: ReactNode;
    sinRelleno?: boolean;
    accionesArriba?: boolean;
}) {
    return (
        <div
            className={cn(
                'flex flex-wrap items-center justify-between gap-4',
                !sinRelleno && 'px-4 py-5 sm:px-6',
            )}
        >
            <div>
                <h2 className="text-[18px] leading-6 font-semibold text-tinta">
                    {titulo}
                </h2>
                {bajada && (
                    <p className="mt-1 text-[14px] leading-[18px] text-tinta-2">
                        {bajada}
                    </p>
                )}
            </div>
            {acciones && (
                <div
                    className={cn(
                        'flex flex-wrap items-center gap-3 sm:shrink-0',
                        accionesArriba && 'sm:self-start',
                    )}
                >
                    {acciones}
                </div>
            )}
        </div>
    );
}

export function Herramientas({ children }: { children: ReactNode }) {
    return (
        <div className="flex flex-wrap items-center gap-3 border-b border-linea p-4">
            {children}
        </div>
    );
}

/** Busca al escribir (con una pausa corta) sin recargar toda la página. */
export function Buscador({
    valor,
    onBuscar,
    placeholder,
    className,
}: {
    valor: string;
    onBuscar: (v: string) => void;
    placeholder: string;
    className?: string;
}) {
    const [texto, setTexto] = useState(valor);

    useEffect(() => {
        if (texto === valor) {
            return;
        }

        const t = setTimeout(() => onBuscar(texto), 350);

        return () => clearTimeout(t);
    }, [texto]); // eslint-disable-line react-hooks/exhaustive-deps

    return (
        <label
            className={cn(
                'relative flex h-10 w-full items-center sm:w-[420px]',
                className,
            )}
        >
            <Icono
                nombre="buscar"
                size={16}
                className="absolute left-3 text-tinta-2"
            />
            <input
                type="search"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                placeholder={placeholder}
                className="h-full w-full rounded-lg border border-borde bg-white pr-3 pl-9 text-[14px] leading-[18px] text-tinta outline-none placeholder:text-tinta-3 focus:border-verde"
            />
        </label>
    );
}

/** Select nativo con el aspecto "Etiqueta: Valor" del Figma. */
export function SelectFiltro({
    etiqueta,
    valor,
    opciones,
    onChange,
    className,
}: {
    etiqueta: string;
    valor: string;
    opciones: { valor: string; label: string }[];
    onChange: (v: string) => void;
    className?: string;
}) {
    const actual =
        opciones.find((o) => o.valor === valor)?.label ?? opciones[0]?.label;

    return (
        <label
            className={cn(
                'relative flex h-10 w-full items-center gap-1.5 rounded-lg border border-borde bg-white px-3 text-[14px] leading-[18px] focus-within:border-verde sm:w-[240px]',
                className,
            )}
        >
            <span className="text-tinta-2">{etiqueta}:</span>
            <span className="truncate font-medium text-tinta">{actual}</span>
            <Icono
                nombre="chevron-abajo"
                size={16}
                className="ml-auto shrink-0 text-tinta-2"
            />
            <select
                aria-label={etiqueta}
                value={valor}
                onChange={(e) => onChange(e.target.value)}
                className="absolute inset-0 cursor-pointer opacity-0"
            >
                {opciones.map((o) => (
                    <option key={o.valor} value={o.valor}>
                        {o.label}
                    </option>
                ))}
            </select>
        </label>
    );
}

export function Th({
    className,
    children,
}: {
    className?: string;
    children?: ReactNode;
}) {
    return (
        <th
            className={cn(
                'h-10 border-b border-linea bg-cabecera pr-2 pl-4 text-left text-[11px] leading-[14px] font-semibold tracking-[0.04em] whitespace-nowrap text-tinta-3 uppercase',
                className,
            )}
        >
            {children}
        </th>
    );
}

export function Td({
    className,
    children,
    colSpan,
}: {
    className?: string;
    children?: ReactNode;
    colSpan?: number;
}) {
    return (
        <td
            colSpan={colSpan}
            className={cn(
                'h-16 border-b border-linea-suave pr-2 pl-4 text-[14px] leading-[18px] text-tinta',
                className,
            )}
        >
            {children}
        </td>
    );
}

export function Tabla({ children }: { children: ReactNode }) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full border-collapse">{children}</table>
        </div>
    );
}

export function Pie({
    izquierda,
    derecha,
}: {
    izquierda: ReactNode;
    derecha?: ReactNode;
}) {
    return (
        <div className="flex min-h-[45px] flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-cabecera px-4 py-2 text-[13px] leading-[17px] text-tinta-2">
            <span>{izquierda}</span>
            {derecha && (
                <span className="font-semibold text-tinta">{derecha}</span>
            )}
        </div>
    );
}

export function Paginacion({ pagina }: { pagina: Paginado<unknown> }) {
    if (pagina.last_page <= 1) {
        return null;
    }

    return (
        <span className="ml-4 inline-flex items-center gap-1">
            {pagina.prev_page_url && (
                <Link
                    href={pagina.prev_page_url}
                    preserveScroll
                    className="rounded px-2 py-0.5 hover:bg-white"
                >
                    ‹ Anterior
                </Link>
            )}
            <span className="px-1">
                {pagina.current_page} / {pagina.last_page}
            </span>
            {pagina.next_page_url && (
                <Link
                    href={pagina.next_page_url}
                    preserveScroll
                    className="rounded px-2 py-0.5 hover:bg-white"
                >
                    Siguiente ›
                </Link>
            )}
        </span>
    );
}

export function Chip({
    codigo,
    categoria,
    className,
}: {
    codigo: string;
    categoria: Categoria;
    className?: string;
}) {
    return (
        <span
            className={cn(
                'inline-flex h-9 min-w-11 shrink-0 items-center justify-center rounded-lg px-1 text-[13px] leading-[17px] font-bold',
                COLOR_CATEGORIA[categoria],
                className,
            )}
        >
            {codigo}
        </span>
    );
}

export function Badge({
    className,
    children,
}: {
    className?: string;
    children: ReactNode;
}) {
    return (
        <span
            className={cn(
                'inline-flex h-[22px] items-center rounded-full px-2.5 text-[12px] leading-4 font-semibold whitespace-nowrap',
                className,
            )}
        >
            {children}
        </span>
    );
}

export function BadgeEstado({
    estado,
    label,
}: {
    estado: string;
    label: string;
}) {
    return <Badge className={COLOR_ESTADO[estado]}>{label}</Badge>;
}

export function Avatar({
    nombre,
    className,
}: {
    nombre: string;
    className?: string;
}) {
    return (
        <span
            className={cn(
                'inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-verde text-[14px] leading-5 font-semibold text-white',
                className,
            )}
        >
            {iniciales(nombre)}
        </span>
    );
}

/** Iniciales en un cuadrado gris: clientes en tablas. */
export function Sigla({
    texto,
    className,
}: {
    texto: string;
    className?: string;
}) {
    return (
        <span
            className={cn(
                'inline-flex h-9 w-11 shrink-0 items-center justify-center rounded-lg bg-gris text-[13px] leading-[17px] font-bold text-grafito',
                className,
            )}
        >
            {iniciales(texto)}
        </span>
    );
}

export function Interruptor({
    activo,
    onChange,
    label,
    disabled,
}: {
    activo: boolean;
    onChange?: (v: boolean) => void;
    label?: string;
    disabled?: boolean;
}) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={activo}
            disabled={disabled}
            onClick={() => onChange?.(!activo)}
            className="inline-flex cursor-pointer items-center gap-2.5 align-top text-[14px] leading-[18px] text-grafito disabled:cursor-default"
        >
            <span
                className={cn(
                    'relative h-5 w-9 rounded-full transition-colors',
                    activo ? 'bg-verde' : 'bg-linea',
                )}
            >
                <span
                    className={cn(
                        'absolute top-0.5 size-4 rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.15)] transition-[left]',
                        activo ? 'left-[18px]' : 'left-0.5',
                    )}
                />
            </span>
            {label ?? (activo ? 'Activo' : 'Inactivo')}
        </button>
    );
}

export function Segmento<T extends string>({
    valor,
    opciones,
    onChange,
    grande = false,
}: {
    valor: T;
    opciones: { valor: T; label: string }[];
    onChange: (v: T) => void;
    /** 54 px de alto, para ir junto a campos de 48 px (filtros del Reporte). */
    grande?: boolean;
}) {
    return (
        <div
            className={cn(
                'inline-flex items-center gap-0.5 rounded-lg bg-gris px-[3px]',
                grande ? 'h-[54px]' : 'h-10',
            )}
        >
            {opciones.map((o) => (
                <button
                    key={o.valor}
                    type="button"
                    onClick={() => onChange(o.valor)}
                    className={cn(
                        'cursor-pointer rounded-md px-[18px] text-[13px] leading-[normal] font-medium transition-colors',
                        grande ? 'h-[42px]' : 'h-7',
                        o.valor === valor
                            ? 'bg-white font-semibold text-tinta shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                            : 'text-tinta-2 hover:text-tinta',
                    )}
                >
                    {o.label}
                </button>
            ))}
        </div>
    );
}

/** − valor + con sumas rápidas (Producto terminado, Ingreso de insumos). */
export function Contador({
    valor,
    onChange,
    unidad,
    rapidos,
    min = 0,
}: {
    valor: number;
    onChange: (v: number) => void;
    unidad: string;
    rapidos: number[];
    min?: number;
}) {
    return (
        <div className="space-y-5">
            <div className="flex items-center gap-3">
                <button
                    type="button"
                    aria-label={`Restar 1 (${unidad})`}
                    onClick={() => onChange(Math.max(min, valor - 1))}
                    className="inline-flex size-[60px] shrink-0 cursor-pointer items-center justify-center rounded-xl border border-borde bg-white text-tinta hover:bg-cabecera sm:size-[72px]"
                >
                    <Icono nombre="menos" size={24} />
                </button>
                <label className="flex h-[60px] min-w-0 flex-1 flex-col items-center justify-center rounded-xl border-2 border-verde bg-white py-2 sm:h-[72px] sm:w-[260px] sm:flex-none">
                    <input
                        type="number"
                        inputMode="numeric"
                        min={min}
                        value={valor}
                        onChange={(e) =>
                            onChange(Math.max(min, Number(e.target.value) || 0))
                        }
                        className="w-full [appearance:textfield] bg-transparent text-center text-[36px] leading-10 font-bold text-tinta outline-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                    <span className="text-[13px] leading-4 font-medium text-tinta-2">
                        {unidad}
                    </span>
                </label>
                <button
                    type="button"
                    aria-label={`Sumar 1 (${unidad})`}
                    onClick={() => onChange(valor + 1)}
                    className="inline-flex size-[60px] shrink-0 cursor-pointer items-center justify-center rounded-xl bg-verde text-white hover:bg-[#276f36] sm:size-[72px]"
                >
                    <Icono nombre="plus" size={24} />
                </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[13px] leading-[17px] font-medium text-tinta-2">
                Sumar rápido:
                {rapidos.map((r) => (
                    <button
                        key={r}
                        type="button"
                        onClick={() => onChange(valor + r)}
                        className="h-[35px] cursor-pointer rounded-full border border-borde bg-white px-3.5 font-medium text-tinta hover:bg-cabecera"
                    >
                        +{r}
                    </button>
                ))}
            </div>
        </div>
    );
}

export function Campo({
    label,
    error,
    className,
    children,
}: {
    label: string;
    error?: string;
    className?: string;
    children: ReactNode;
}) {
    return (
        <label className={cn('block', className)}>
            <span className="mb-2 block text-[14px] leading-[19px] font-medium text-tinta">
                {label}
            </span>
            {children}
            {error && (
                <span className="mt-1 block text-[12px] text-red-700">
                    {error}
                </span>
            )}
        </label>
    );
}

export const INPUT =
    'h-12 w-full rounded-lg border border-borde bg-white px-3.5 text-[14px] text-tinta outline-none placeholder:text-tinta-3 focus:border-verde disabled:bg-cabecera';

/** Navega con los filtros actualizados conservando el resto de la página. */
export function useFiltros(url: string, filtros: Record<string, unknown>) {
    return (cambios: Record<string, unknown>) => {
        const todos: Record<string, unknown> = {
            ...filtros,
            ...cambios,
            page: undefined,
        };
        const query = Object.fromEntries(
            Object.entries(todos)
                .filter(([, v]) => v !== '' && v !== null && v !== undefined)
                .map(([k, v]) => [k, String(v)]),
        );
        router.get(url, query, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });
    };
}

/** "Desde: 02/11/2026 📅" del Figma: date nativo con su etiqueta adentro. */
export function FechaFiltro({
    etiqueta,
    valor,
    onChange,
    icono = 'calendario',
    className,
}: {
    etiqueta: string;
    valor: string;
    onChange: (v: string) => void;
    icono?: NombreIcono;
    className?: string;
}) {
    return (
        <label
            className={cn(
                'flex h-10 w-[180px] items-center gap-1.5 rounded-lg border border-borde bg-white px-3 text-[14px] leading-[18px] focus-within:border-verde',
                className,
            )}
        >
            <span className="text-tinta-2">{etiqueta}:</span>
            <input
                type="date"
                value={valor}
                onChange={(e) => e.target.value && onChange(e.target.value)}
                className={cn(
                    'relative min-w-0 flex-1 bg-transparent font-medium text-tinta outline-none',
                    FECHA_NATIVA,
                )}
            />
            <Icono
                nombre={icono}
                size={16}
                className="pointer-events-none shrink-0 text-tinta-2"
            />
        </label>
    );
}

export function opcionesDeposito(
    depositos: { id: number; nombre: string }[],
    todos = 'Todos',
) {
    return [
        { valor: '', label: todos },
        ...depositos.map((d) => ({ valor: String(d.id), label: d.nombre })),
    ];
}

/** Avatar chico de 24 px con iniciales (vendedor, chofer). */
export function Inicial({ nombre }: { nombre: string }) {
    return (
        <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[11px] leading-[14px] font-semibold text-blue-700">
            {iniciales(nombre)}
        </span>
    );
}

/** Ventana para confirmar una acción que no se deshace (borrar). */
export function Confirmar({
    abierto,
    onCerrar,
    titulo,
    texto,
    accion,
    confirmar = 'Eliminar',
    cerrar = 'Cancelar',
    motivo: pideMotivo,
}: {
    abierto: boolean;
    onCerrar: () => void;
    titulo: string;
    texto: ReactNode;
    accion: RouteDefinition<'delete' | 'post' | 'put' | 'patch'>;
    confirmar?: string;
    cerrar?: string;
    /** Con texto, pide un motivo obligatorio con esa etiqueta y lo manda como `motivo`. */
    motivo?: string;
}) {
    const [enviando, setEnviando] = useState(false);
    const [motivo, setMotivo] = useState('');

    return (
        <Dialog open={abierto} onOpenChange={(v) => !v && onCerrar()}>
            <DialogContent className="max-w-[440px] gap-0 rounded-xl border-linea p-6">
                <DialogTitle className="text-[18px] font-semibold text-tinta">
                    {titulo}
                </DialogTitle>
                <DialogDescription className="mt-2 text-[14px] leading-5 text-tinta-2">
                    {texto}
                </DialogDescription>
                {pideMotivo && (
                    <label className="mt-4 block">
                        <span className="mb-2 block text-[14px] leading-[19px] font-medium text-tinta">
                            {pideMotivo}
                        </span>
                        <textarea
                            value={motivo}
                            onChange={(e) => setMotivo(e.target.value)}
                            maxLength={500}
                            rows={3}
                            autoFocus
                            className={cn(INPUT, 'h-auto py-2.5')}
                        />
                    </label>
                )}
                <div className="mt-6 flex justify-end gap-3">
                    <Boton variante="secundario" onClick={onCerrar}>
                        {cerrar}
                    </Boton>
                    <Boton
                        disabled={enviando || (!!pideMotivo && !motivo.trim())}
                        className="h-[35px] bg-red-700 text-[13px] hover:bg-red-800"
                        onClick={() =>
                            router.visit(accion.url, {
                                method: accion.method,
                                data: pideMotivo ? { motivo } : {},
                                preserveScroll: true,
                                onStart: () => setEnviando(true),
                                onFinish: () => {
                                    setEnviando(false);
                                    onCerrar();
                                },
                            })
                        }
                    >
                        {confirmar}
                    </Boton>
                </div>
            </DialogContent>
        </Dialog>
    );
}

/** Número en negrita con su unidad en gris: "14 cajones". */
/** `guion`: color del «—» cuando no hay cantidad (el Figma lo usa gris en unas tablas y negro en otras). */
export function Cifra({
    valor,
    unidad,
    guion = 'text-tinta-3',
}: {
    valor: number;
    unidad?: string;
    guion?: string;
}) {
    return valor ? (
        <span className="whitespace-nowrap">
            <span className="font-semibold text-tinta">
                {new Intl.NumberFormat('es-AR').format(valor)}
            </span>
            {unidad && <span className="ml-1.5 text-tinta-2">{unidad}</span>}
        </span>
    ) : (
        <span className={cn('font-semibold', guion)}>—</span>
    );
}

/** Oculta el ícono nativo del date (queda el del Figma) pero deja todo el campo abriendo el calendario. */
export const FECHA_NATIVA =
    '[&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-auto [&::-webkit-calendar-picker-indicator]:w-auto [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0';

/** Ventana con formulario (alta o edición): título, campos y botones Cancelar / Guardar. */
export function Ventana({
    abierto,
    onCerrar,
    titulo,
    bajada,
    onGuardar,
    guardando,
    guardar = 'Guardar cambios',
    ancho = 'max-w-[520px]',
    children,
}: {
    abierto: boolean;
    onCerrar: () => void;
    titulo: string;
    bajada?: ReactNode;
    onGuardar: () => void;
    guardando?: boolean;
    guardar?: string;
    ancho?: string;
    children: ReactNode;
}) {
    return (
        <Dialog open={abierto} onOpenChange={(v) => !v && onCerrar()}>
            <DialogContent
                className={cn('gap-0 rounded-xl border-linea p-0', ancho)}
            >
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        onGuardar();
                    }}
                >
                    <div className="border-b border-linea px-6 py-5">
                        <DialogTitle className="text-[18px] leading-6 font-semibold text-tinta">
                            {titulo}
                        </DialogTitle>
                        <DialogDescription
                            className={cn(
                                'mt-1 text-[14px] leading-[18px] text-tinta-2',
                                !bajada && 'sr-only',
                            )}
                        >
                            {bajada ?? titulo}
                        </DialogDescription>
                    </div>
                    <div className="max-h-[70vh] space-y-5 overflow-y-auto px-6 py-5">
                        {children}
                    </div>
                    <div className="flex justify-end gap-3 border-t border-linea px-6 py-4">
                        <Boton
                            type="button"
                            variante="secundario"
                            onClick={onCerrar}
                        >
                            Cancelar
                        </Boton>
                        <Boton type="submit" icono="check" disabled={guardando}>
                            {guardar}
                        </Boton>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/** Desplegable de formulario con la flecha del Figma (48 px, borde gris). */
export function Lista({
    className,
    children,
    ...props
}: ComponentProps<'select'>) {
    return (
        <span className="relative block">
            <select
                className={cn(
                    INPUT,
                    'cursor-pointer appearance-none pr-10',
                    className,
                )}
                {...props}
            >
                {children}
            </select>
            <Icono
                nombre="chevron-abajo"
                size={18}
                className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-tinta-2"
            />
        </span>
    );
}

/** Abre la ventana de alta cuando se llega desde Configuración con "?nuevo=1". */
export function useAltaDesdeUrl(editable: boolean, abrir: () => void) {
    useEffect(() => {
        if (
            editable &&
            new URLSearchParams(window.location.search).has('nuevo')
        ) {
            abrir();
        }
    }, [editable]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Íconos de editar y borrar de las filas: 18 px, sin fondo, separados 16 px. */
export const ACCION_FILA =
    'inline-flex size-auto cursor-pointer items-center justify-center rounded p-0 text-tinta-2 hover:bg-transparent hover:text-tinta disabled:cursor-not-allowed disabled:opacity-40';
