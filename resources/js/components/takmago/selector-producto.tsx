import type { CSSProperties, KeyboardEvent } from 'react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icono } from '@/components/takmago/icono';
import { Chip } from '@/components/takmago/ui';
import type { Categoria, Producto } from '@/lib/takmago';
import { etiquetaProducto, fmt } from '@/lib/takmago';
import { cn } from '@/lib/utils';

/** Pausa entre que se deja de tipear y se filtra la lista. */
const PAUSA = 180;

/** Sin tildes ni mayúsculas, para que «carton» encuentre «Cartón». */
const normalizar = (s: string) =>
    s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Cada palabra tipeada tiene que aparecer en el código, el nombre, la descripción o la medida. */
function filtrar(productos: Producto[], texto: string) {
    const palabras = normalizar(texto).split(/\s+/).filter(Boolean);

    if (!palabras.length) {
        return productos;
    }

    return productos.filter((p) => {
        const donde = normalizar(
            [p.codigo, p.nombre, p.descripcion, p.medida, p.categoria].join(
                ' ',
            ),
        );

        return palabras.every((w) => donde.includes(w));
    });
}

type Props = {
    productos: Producto[];
    valor: number | null;
    onElegir: (id: number) => void;
    /** Productos que ya están en otras filas del pedido: se marcan, no se bloquean. */
    usados?: Set<number>;
    /** Disponible de cada producto, para mostrarlo en la lista. */
    disponible?: (id: number) => number;
    /** Color del chip: el de la categoría (Avícola) o gris (Recyclamen, como en el Figma). */
    colorChip?: (p: Producto) => Categoria;
    disabled?: boolean;
    /** Se abre apenas aparece (al tocar «Agregar producto»). */
    abrirAlMontar?: boolean;
    /** Después de elegir, a dónde va el foco (la primera cantidad de la fila). */
    onElegido?: () => void;
    /** Mostrar la descripción debajo del nombre en el campo (en la lista siempre se ve). */
    conDescripcion?: boolean;
};

/**
 * Selector de producto con búsqueda: se ve y se usa como un select (clic, flechas, Enter, Escape), pero al
 * abrirlo se puede tipear y la lista se filtra. La lista va en un portal para que no la recorte el scroll
 * horizontal de la tabla.
 */
export function SelectorProducto({
    productos,
    valor,
    onElegir,
    usados,
    disponible,
    colorChip = (p) => p.categoria,
    disabled,
    abrirAlMontar,
    onElegido,
    conDescripcion = true,
}: Props) {
    const id = useId();
    const caja = useRef<HTMLDivElement>(null);
    const input = useRef<HTMLInputElement>(null);
    const panel = useRef<HTMLDivElement>(null);
    const [abierto, setAbierto] = useState(false);
    const [texto, setTexto] = useState('');
    const [filtro, setFiltro] = useState('');
    const [activo, setActivo] = useState(0);
    const [lugar, setLugar] = useState<CSSProperties>({});
    const elegido = productos.find((p) => p.id === valor) ?? null;
    const lista = filtrar(productos, filtro);
    // Recyclamen agrupa por medida (R17, R13); Avícola va de corrido.
    const agrupar = productos.some((p) => p.medida);

    // El filtro sigue al texto con una pausa corta: tipear rápido no recalcula la lista en cada tecla.
    useEffect(() => {
        const t = setTimeout(() => setFiltro(texto), PAUSA);

        return () => clearTimeout(t);
    }, [texto]);

    // Al filtrar, la opción marcada vuelve a la primera.
    useEffect(() => setActivo(0), [filtro]);

    useEffect(() => {
        if (abrirAlMontar && !disabled) {
            abrir();
        }
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // La lista se ubica debajo del campo (o arriba si no entra) y lo sigue al hacer scroll o cambiar el tamaño.
    useLayoutEffect(() => {
        if (!abierto) {
            return;
        }

        const ubicar = () => {
            const r = caja.current?.getBoundingClientRect();

            if (!r) {
                return;
            }

            const alto = Math.min(340, window.innerHeight - 24);
            const abajo = window.innerHeight - r.bottom - 12;
            const arriba = abajo < 220 && r.top > abajo;
            const ancho = Math.max(r.width, 340);
            setLugar({
                left: Math.max(
                    8,
                    Math.min(r.left, window.innerWidth - ancho - 8),
                ),
                width: ancho,
                maxHeight: arriba
                    ? Math.min(alto, r.top - 12)
                    : Math.min(alto, abajo),
                ...(arriba
                    ? { bottom: window.innerHeight - r.top + 6 }
                    : { top: r.bottom + 6 }),
            });
        };
        ubicar();
        window.addEventListener('scroll', ubicar, true);
        window.addEventListener('resize', ubicar);

        return () => {
            window.removeEventListener('scroll', ubicar, true);
            window.removeEventListener('resize', ubicar);
        };
    }, [abierto]);

    // Un clic fuera del campo y de la lista la cierra.
    useEffect(() => {
        if (!abierto) {
            return;
        }

        // Se mira el recorrido del evento y no `contains`: el mismo clic que abre la lista reemplaza el botón
        // por el input, y ese botón ya no estaría dentro del campo cuando el evento llega al documento.
        const fuera = (e: MouseEvent) => {
            const camino = e.composedPath();

            if (
                !(caja.current && camino.includes(caja.current)) &&
                !(panel.current && camino.includes(panel.current))
            ) {
                cerrar();
            }
        };
        document.addEventListener('mousedown', fuera);

        return () => document.removeEventListener('mousedown', fuera);
    }, [abierto]);

    // La opción marcada con el teclado siempre queda a la vista.
    useEffect(() => {
        panel.current
            ?.querySelector(`[data-indice="${activo}"]`)
            ?.scrollIntoView({ block: 'nearest' });
    }, [activo, abierto]);

    function abrir() {
        setTexto('');
        setFiltro('');
        setActivo(
            Math.max(
                0,
                productos.findIndex((p) => p.id === valor),
            ),
        );
        setAbierto(true);
        requestAnimationFrame(() => input.current?.focus());
    }

    function cerrar() {
        setAbierto(false);
        setTexto('');
    }

    function elegir(p: Producto) {
        onElegir(p.id);
        cerrar();
        requestAnimationFrame(() => onElegido?.());
    }

    function teclas(e: KeyboardEvent<HTMLInputElement>) {
        // Enter justo después de tipear usa lo tipeado, aunque la pausa del filtro no haya terminado.
        const actual = texto === filtro ? lista : filtrar(productos, texto);

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActivo((i) => Math.min(i + 1, actual.length - 1));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActivo((i) => Math.max(i - 1, 0));
        } else if (e.key === 'Enter') {
            e.preventDefault();
            const p = actual[texto === filtro ? activo : 0];

            if (p) {
                elegir(p);
            }
        } else if (e.key === 'Escape') {
            e.preventDefault();
            cerrar();
        } else if (e.key === 'Tab') {
            cerrar();
        }
    }

    // Solo lectura (pedido que ya salió o sin permiso): el producto tal cual, sin aspecto de campo.
    if (disabled) {
        return elegido ? (
            <span className="flex items-center gap-3">
                <Chip
                    codigo={etiquetaProducto(elegido)}
                    categoria={colorChip(elegido)}
                />
                <Nombre p={elegido} descripcion={conDescripcion} />
            </span>
        ) : (
            <span className="text-tinta-3">Sin producto</span>
        );
    }

    return (
        <div
            ref={caja}
            className={cn(
                'relative flex h-12 w-full min-w-[180px] cursor-pointer items-center gap-3 rounded-lg border bg-white pr-9 pl-1.5 transition-colors',
                abierto
                    ? 'border-verde ring-3 ring-verde/15'
                    : 'border-borde hover:border-tinta-3',
            )}
            onMouseDown={(e) => {
                // El clic en el campo abre o cierra; dentro del input abierto deja tipear.
                if (e.target === input.current) {
                    return;
                }

                e.preventDefault();

                if (abierto) {
                    cerrar();
                } else {
                    abrir();
                }
            }}
        >
            {abierto ? (
                <>
                    <span className="flex size-9 shrink-0 items-center justify-center text-tinta-2">
                        <Icono nombre="buscar" size={18} />
                    </span>
                    <input
                        ref={input}
                        role="combobox"
                        aria-expanded
                        aria-controls={`${id}-lista`}
                        aria-activedescendant={
                            lista[activo] ? `${id}-${activo}` : undefined
                        }
                        aria-autocomplete="list"
                        aria-label="Buscar producto"
                        value={texto}
                        onChange={(e) => setTexto(e.target.value)}
                        onKeyDown={teclas}
                        placeholder={
                            elegido
                                ? elegido.nombre
                                : 'Buscá por nombre o código…'
                        }
                        className="h-full w-0 min-w-0 flex-1 bg-transparent text-[14px] leading-[18px] text-tinta outline-none placeholder:text-tinta-3"
                    />
                </>
            ) : (
                <button
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={false}
                    aria-label={
                        elegido
                            ? `Producto: ${elegido.nombre}. Cambiar`
                            : 'Elegir producto'
                    }
                    onKeyDown={(e) => {
                        if (
                            ['ArrowDown', 'Enter', ' '].includes(e.key) ||
                            e.key.length === 1
                        ) {
                            e.preventDefault();
                            abrir();

                            // Tipear sobre el campo cerrado abre la lista y ya empieza a buscar.
                            if (e.key.length === 1 && e.key !== ' ') {
                                setTexto(e.key);
                            }
                        }
                    }}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left outline-none"
                >
                    {elegido ? (
                        <>
                            <Chip
                                codigo={etiquetaProducto(elegido)}
                                categoria={colorChip(elegido)}
                            />
                            <Nombre p={elegido} descripcion={conDescripcion} />
                        </>
                    ) : (
                        <>
                            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-dashed border-borde text-tinta-3">
                                <Icono nombre="productos" size={18} />
                            </span>
                            <span className="truncate text-[14px] leading-[18px] text-tinta-3">
                                Elegí un producto
                            </span>
                        </>
                    )}
                </button>
            )}
            <Icono
                nombre="chevron-abajo"
                size={18}
                className={cn(
                    'pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-tinta-2 transition-transform',
                    abierto && 'rotate-180',
                )}
            />

            {abierto &&
                createPortal(
                    <div
                        ref={panel}
                        id={`${id}-lista`}
                        role="listbox"
                        aria-label="Productos"
                        style={lugar}
                        className="fixed z-[60] overflow-y-auto overscroll-contain rounded-xl border border-linea bg-white p-1.5 shadow-[0_12px_32px_rgba(16,24,40,0.14)]"
                    >
                        {!lista.length && (
                            <p className="px-3 py-6 text-center text-[13px] leading-[18px] text-tinta-2">
                                Ningún producto coincide con «{texto}».
                            </p>
                        )}
                        {lista.map((p, i) => {
                            const grupo =
                                agrupar &&
                                (i === 0 || lista[i - 1].medida !== p.medida);
                            const marcado = p.id === valor;
                            const cant = disponible?.(p.id);

                            return (
                                <div key={p.id}>
                                    {grupo && (
                                        <p className="px-3 pt-2.5 pb-1.5 text-[11px] leading-[14px] font-semibold tracking-[0.06em] text-tinta-3 uppercase">
                                            {p.medida ?? 'Otros'}
                                        </p>
                                    )}
                                    <div
                                        id={`${id}-${i}`}
                                        role="option"
                                        aria-selected={marcado}
                                        data-indice={i}
                                        onMouseEnter={() => setActivo(i)}
                                        onMouseDown={(e) => {
                                            e.preventDefault();
                                            elegir(p);
                                        }}
                                        className={cn(
                                            'flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5',
                                            i === activo && 'bg-gris-menu',
                                            marcado && 'bg-verde-50',
                                        )}
                                    >
                                        <Chip
                                            codigo={etiquetaProducto(p)}
                                            categoria={colorChip(p)}
                                            className="h-8 min-w-10 text-[12px]"
                                        />
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-[14px] leading-[18px] font-semibold text-tinta">
                                                {p.nombre}
                                            </span>
                                            <span className="block truncate text-[12px] leading-4 text-tinta-2">
                                                {[
                                                    p.descripcion,
                                                    usados?.has(p.id) &&
                                                        !marcado &&
                                                        'ya está en el pedido',
                                                ]
                                                    .filter(Boolean)
                                                    .join(' · ') || p.codigo}
                                            </span>
                                        </span>
                                        {cant !== undefined && (
                                            <span
                                                className={cn(
                                                    'shrink-0 text-right text-[12px] leading-4 whitespace-nowrap',
                                                    cant > 0
                                                        ? 'text-tinta-2'
                                                        : 'font-semibold text-red-700',
                                                )}
                                            >
                                                {cant > 0
                                                    ? `${fmt(cant)} disp.`
                                                    : 'Sin stock'}
                                            </span>
                                        )}
                                        <Icono
                                            nombre="check"
                                            size={16}
                                            className={cn(
                                                'shrink-0 text-verde',
                                                !marcado && 'invisible',
                                            )}
                                        />
                                    </div>
                                </div>
                            );
                        })}
                    </div>,
                    document.body,
                )}
        </div>
    );
}

function Nombre({ p, descripcion }: { p: Producto; descripcion: boolean }) {
    return (
        <span className="min-w-0">
            <span className="block truncate text-[14px] leading-[18px] font-semibold text-tinta">
                {p.nombre}
            </span>
            {descripcion && p.descripcion && (
                <span className="mt-0.5 block truncate text-[12px] leading-4 text-tinta-2">
                    {p.descripcion}
                </span>
            )}
        </span>
    );
}
