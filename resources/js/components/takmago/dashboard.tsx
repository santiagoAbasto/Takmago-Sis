import type { ReactNode } from 'react';
import { Icono } from '@/components/takmago/icono';
import type { NombreIcono } from '@/components/takmago/icono';
import { Chip, Tarjeta, TarjetaTitulo } from '@/components/takmago/ui';
import { cantidad, cantidadInsumo, enBultos, useSistema } from '@/lib/sistema';
import type { Producto } from '@/lib/takmago';
import { etiquetaProducto, fmt } from '@/lib/takmago';
import { cn } from '@/lib/utils';

/** Piezas que comparten los dashboards de Avícola y Recyclamen. */

/** "Resumen producción": ícono + título, la cifra grande con su unidad y una línea de detalle. */
export function TarjetaCifra({
    icono,
    titulo,
    valor,
    unidad,
    detalle,
}: {
    icono: NombreIcono;
    titulo: string;
    valor: number;
    unidad: string;
    detalle: ReactNode;
}) {
    return (
        <Tarjeta className="flex h-[129px] flex-col gap-2 px-6 py-5">
            <p className="flex h-[18px] items-center gap-2 text-[13px] leading-[17px] font-medium text-tinta-2">
                <Icono nombre={icono} size={18} className="text-tinta-2" />
                {titulo}
            </p>
            <p className="flex items-baseline gap-1.5">
                <span className="text-[28px] leading-9 font-bold text-tinta">
                    {fmt(valor)}
                </span>
                <span className="text-[15px] leading-5 font-medium text-grafito">
                    {unidad}
                </span>
            </p>
            <p className="text-[13px] leading-[17px] text-tinta-2">{detalle}</p>
        </Tarjeta>
    );
}

export function Leyenda({ color, texto }: { color: string; texto: string }) {
    return (
        <span className="flex items-center gap-1.5 text-[12px] leading-4 font-medium">
            <span className={cn('size-2.5 rounded-[3px]', color)} />
            {texto}
        </span>
    );
}

/** Aviso de un producto o insumo (rojo: urgente, ámbar: atención) con su sigla, nombre, detalle y cantidad. */
export function Aviso({
    rojo,
    sigla,
    nombre,
    detalle,
    cantidad,
}: {
    rojo: boolean;
    sigla: ReactNode;
    nombre: ReactNode;
    detalle: ReactNode;
    cantidad: ReactNode;
}) {
    return (
        <div
            className={cn(
                'flex items-center gap-3 rounded-[10px] border-l-4 py-2.5 pr-4 pl-3',
                rojo
                    ? 'border-red-700 bg-red-100'
                    : 'border-amber-700 bg-amber-100',
            )}
        >
            <span
                className={cn(
                    'inline-flex h-8 min-w-10 items-center justify-center rounded-md bg-white px-1 text-[12px] leading-[normal] font-bold',
                    rojo ? 'text-red-700' : 'text-amber-700',
                )}
            >
                {sigla}
            </span>
            <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] leading-[normal] font-semibold text-tinta">
                    {nombre}
                </span>
                <span
                    className={cn(
                        'mt-0.5 block text-[12px] leading-[normal]',
                        rojo ? 'text-red-700' : 'text-amber-700',
                    )}
                >
                    {detalle}
                </span>
            </span>
            <span className="text-[14px] leading-[normal] font-semibold whitespace-nowrap text-tinta">
                {cantidad}
            </span>
        </div>
    );
}

type Estado = 'sin_stock' | 'bajo';
/** Lo que hay que reponer (App\Support\Reposicion). Las cantidades de producto van en la unidad de conteo. */
export type Reponer = {
    insumos: {
        id: number;
        codigo: string;
        nombre: string;
        categoria: string;
        unidad: string;
        stock_minimo: number | null;
        cantidad: number | null;
        estado: Estado;
    }[];
    productos: {
        producto_id: number;
        cajones: number;
        minimo: number;
        estado: Estado;
    }[];
};

/** Alarma de stock mínimo de los dos dashboards: insumos para pedir y productos para producir. */
export function TarjetaReponer({
    reponer,
    productos,
}: {
    reponer: Reponer;
    productos: Producto[];
}) {
    const sistema = useSistema();
    const porId = new Map(productos.map((p) => [p.id, p]));

    return (
        <Tarjeta className="mt-6 p-6">
            <TarjetaTitulo
                sinRelleno
                accionesArriba
                titulo="Para reponer"
                bajada="Insumos y productos sin stock o por debajo de su mínimo. Conviene pedirlos o producirlos antes del próximo turno."
                acciones={
                    <span className="flex gap-4 text-tinta-2">
                        <Leyenda color="bg-amber-700" texto="Stock bajo" />
                        <Leyenda color="bg-red-700" texto="Sin stock" />
                    </span>
                }
            />
            {reponer.insumos.length + reponer.productos.length ? (
                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {reponer.productos.map((r) => {
                        const p = porId.get(r.producto_id);
                        // En bultos enteros, como se carga el mínimo: así se comparan de un vistazo.
                        const enBulto = (n: number) =>
                            cantidad(
                                sistema,
                                'bulto',
                                Math.floor(enBultos(sistema, n, p)),
                            );

                        return (
                            <Aviso
                                key={`p${r.producto_id}`}
                                rojo={r.estado === 'sin_stock'}
                                sigla={p && etiquetaProducto(p)}
                                nombre={p?.nombre}
                                detalle={`Producto · mínimo ${enBulto(r.minimo)}`}
                                cantidad={
                                    r.cajones > 0
                                        ? enBulto(r.cajones)
                                        : 'Sin stock'
                                }
                            />
                        );
                    })}
                    {reponer.insumos.map((i) => (
                        <Aviso
                            key={`i${i.id}`}
                            rojo={i.estado === 'sin_stock'}
                            sigla={i.codigo}
                            nombre={i.nombre}
                            detalle={`${i.categoria} · ${
                                i.stock_minimo
                                    ? `mínimo ${cantidadInsumo(i.stock_minimo, i.unidad)}`
                                    : 'se terminó'
                            }`}
                            cantidad={
                                i.cantidad !== null && i.cantidad > 0
                                    ? cantidadInsumo(i.cantidad, i.unidad)
                                    : 'Sin stock'
                            }
                        />
                    ))}
                </div>
            ) : (
                <p className="mt-4 text-[14px] text-tinta-2">
                    No hay nada para reponer.
                </p>
            )}
        </Tarjeta>
    );
}

export type Barra = { producto_id: number; valor: number };

/**
 * "Artículos vendidos": una barra por producto con su cifra arriba y el chip abajo.
 * `debajo` agrega una línea bajo el chip (Recyclamen muestra el color del maple).
 */
export function Barras({
    items,
    productos,
    unidad,
    debajo,
}: {
    items: Barra[];
    productos: Map<number, Producto>;
    unidad: string;
    debajo?: (p: Producto) => ReactNode;
}) {
    const max = Math.max(1, ...items.map((i) => i.valor));

    if (!items.length) {
        return (
            <p className="py-16 text-center text-[13px] text-tinta-2">
                No hay pedidos en este período.
            </p>
        );
    }

    return (
        <div className="overflow-x-auto">
            <div className="min-w-[560px]">
                <div className="flex h-40 items-end border-b border-linea">
                    {items.map((i) => (
                        <div
                            key={i.producto_id}
                            className="flex flex-1 flex-col items-center justify-end gap-1.5"
                        >
                            <span className="text-[12px] leading-4 font-semibold text-tinta">
                                {fmt(i.valor)}
                            </span>
                            <span
                                className="w-8 rounded-t-md bg-verde"
                                style={{
                                    height: `${Math.max(4, (i.valor / max) * 130)}px`,
                                }}
                                title={`${productos.get(i.producto_id)?.nombre}: ${fmt(i.valor)} ${unidad}`}
                            />
                        </div>
                    ))}
                </div>
                <div className="flex pt-3">
                    {items.map((i) => {
                        const p = productos.get(i.producto_id);

                        return (
                            <div
                                key={i.producto_id}
                                className="flex flex-1 flex-col items-center gap-1.5"
                            >
                                {p && (
                                    <Chip
                                        codigo={etiquetaProducto(p)}
                                        categoria={p.categoria}
                                        className="h-7 min-w-10 text-[12px] leading-4"
                                    />
                                )}
                                {p && debajo && (
                                    <span className="text-[11px] leading-[14px] text-tinta-2">
                                        {debajo(p)}
                                    </span>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
