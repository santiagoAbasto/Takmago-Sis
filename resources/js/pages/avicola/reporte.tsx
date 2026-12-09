import { Head, router } from '@inertiajs/react';
import { useState } from 'react';
import { Icono } from '@/components/takmago/icono';
import {
    Boton,
    Campo,
    Chip,
    Encabezado,
    FECHA_NATIVA,
    INPUT,
    Lista,
    Pie,
    Segmento,
    Tarjeta,
    TarjetaTitulo,
} from '@/components/takmago/ui';
import type { Producto } from '@/lib/avicola';
import {
    desglose,
    diaSemana,
    fecha,
    fmt,
    hoyISO,
    palletsYCajones,
    sumarDias,
} from '@/lib/avicola';
import { cn } from '@/lib/utils';
import reporte from '@/routes/avicola/reporte';

type Fila = { producto_id: number; stock: number; ventas: number };
type Filtros = { desde: string; hasta: string; producto: number | null };
type Vista = 'diaria' | 'mensual';

type Props = { filtros: Filtros; filas: Fila[]; productos: Producto[] };

const ALTO = 200;

/** Primer y último día del mes de una fecha 'YYYY-MM-DD'. */
function mes(dia: string) {
    const [a, m] = dia.split('-').map(Number);
    const ultimo = new Date(a, m, 0).getDate();

    return {
        desde: `${dia.slice(0, 7)}-01`,
        hasta: `${dia.slice(0, 7)}-${String(ultimo).padStart(2, '0')}`,
    };
}

function CampoFecha({
    label,
    valor,
    onChange,
}: {
    label: string;
    valor: string;
    onChange: (v: string) => void;
}) {
    return (
        <Campo label={label} className="w-[220px]">
            <span className="relative block">
                <Icono
                    nombre="calendario"
                    size={18}
                    className="pointer-events-none absolute top-1/2 left-3.5 z-10 -translate-y-1/2 text-tinta-2"
                />
                <input
                    type="date"
                    value={valor}
                    onChange={(e) => e.target.value && onChange(e.target.value)}
                    className={cn(INPUT, 'relative pl-10', FECHA_NATIVA)}
                />
            </span>
        </Campo>
    );
}

export default function Reporte({ filtros, filas, productos }: Props) {
    const porId = new Map(productos.map((p) => [p.id, p]));
    const esMes =
        filtros.desde.endsWith('-01') &&
        mes(filtros.desde).hasta === filtros.hasta;
    const [f, setF] = useState<Filtros>(filtros);
    const [vista, setVista] = useState<Vista>(esMes ? 'mensual' : 'diaria');
    const manana = sumarDias(hoyISO(), 1);
    const unDia = filtros.desde === filtros.hasta;
    const deManana = unDia && filtros.desde === manana;
    const ventasDe = deManana
        ? 'Ventas de mañana'
        : unDia
          ? `Ventas del ${fecha(filtros.desde)}`
          : 'Ventas del período';
    const max = Math.max(1, ...filas.flatMap((r) => [r.stock, r.ventas]));
    const suma = (clave: 'stock' | 'ventas') =>
        filas.reduce(
            (acc, r) => {
                const d = desglose(
                    r[clave],
                    porId.get(r.producto_id)?.cajones_por_pallet ?? null,
                );

                return {
                    pallets: acc.pallets + d.pallets,
                    cajones: acc.cajones + d.cajones,
                };
            },
            { pallets: 0, cajones: 0 },
        );

    const aplicar = (cambios: Partial<Filtros> = {}) => {
        const todo = { ...f, ...cambios };
        router.get(
            reporte.index.url(),
            Object.fromEntries(
                Object.entries(todo).filter(([, v]) => v !== null && v !== ''),
            ) as Record<string, string>,
            { preserveScroll: true, preserveState: true },
        );
    };

    const cambiarVista = (v: Vista) => {
        setVista(v);
        const rango =
            v === 'mensual' ? mes(f.desde) : { desde: manana, hasta: manana };
        setF({ ...f, ...rango });
        aplicar(rango);
    };

    const bajada = unDia
        ? `Pedidos cargados para el ${diaSemana(filtros.desde).toLowerCase()} ${fecha(filtros.desde)} comparados con el stock de hoy · en pallets y cajones`
        : `Pedidos con entrega del ${fecha(filtros.desde)} al ${fecha(filtros.hasta)} comparados con el stock de hoy · en pallets y cajones`;

    return (
        <>
            <Head title="Reporte" />
            <Encabezado
                titulo="Reporte"
                bajada="Ventas vs stock para decidir precios de productos que vencen rápido"
                accionesAbajo
                acciones={
                    <Boton
                        variante="secundario"
                        icono="reporte"
                        href={reporte.export.url({
                            query: {
                                desde: filtros.desde,
                                hasta: filtros.hasta,
                                ...(filtros.producto
                                    ? { producto: filtros.producto }
                                    : {}),
                            },
                        })}
                        descarga
                    >
                        Exportar reporte
                    </Boton>
                }
            />

            <Tarjeta className="mt-6 flex items-end gap-4 px-6 py-5">
                <CampoFecha
                    label="Desde"
                    valor={f.desde}
                    onChange={(desde) => setF({ ...f, desde })}
                />
                <CampoFecha
                    label="Hasta"
                    valor={f.hasta}
                    onChange={(hasta) => setF({ ...f, hasta })}
                />
                <Campo label="Producto" className="w-[260px]">
                    <span className="relative block">
                        <Icono
                            nombre="productos"
                            size={18}
                            className="pointer-events-none absolute top-1/2 left-3.5 z-10 -translate-y-1/2 text-tinta-2"
                        />
                        <Lista
                            value={f.producto ?? ''}
                            onChange={(e) =>
                                setF({
                                    ...f,
                                    producto: e.target.value
                                        ? Number(e.target.value)
                                        : null,
                                })
                            }
                            className="pl-10"
                        >
                            <option value="">Todos</option>
                            {productos.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.nombre}
                                </option>
                            ))}
                        </Lista>
                    </span>
                </Campo>
                <div>
                    <span className="mb-2 block text-[14px] leading-[normal] font-medium text-tinta">
                        Vista
                    </span>
                    <Segmento<Vista>
                        grande
                        valor={vista}
                        opciones={[
                            { valor: 'diaria', label: 'Diaria' },
                            { valor: 'mensual', label: 'Mensual' },
                        ]}
                        onChange={cambiarVista}
                    />
                </div>
                <Boton
                    icono="check"
                    className="ml-auto"
                    onClick={() => aplicar()}
                >
                    Aplicar filtros
                </Boton>
            </Tarjeta>

            <Tarjeta className="mt-6 p-6">
                <TarjetaTitulo
                    sinRelleno
                    titulo={`${ventasDe} vs stock actual`}
                    bajada={bajada}
                    acciones={
                        <span className="flex items-center gap-6">
                            <span className="flex items-center gap-4 text-[12px] leading-4 font-medium text-tinta-2">
                                <span className="flex items-center gap-1.5">
                                    <span className="size-2.5 rounded-[3px] bg-borde" />{' '}
                                    Stock actual
                                </span>
                                <span className="flex items-center gap-1.5">
                                    <span className="size-2.5 rounded-[3px] bg-verde" />{' '}
                                    {ventasDe}
                                </span>
                            </span>
                            <Segmento<Vista>
                                valor={vista}
                                opciones={[
                                    { valor: 'diaria', label: 'Diario' },
                                    { valor: 'mensual', label: 'Mensual' },
                                ]}
                                onChange={cambiarVista}
                            />
                        </span>
                    }
                />
                <div className="mt-3 flex h-[224px] items-end border-b border-linea">
                    {filas.map((r) => {
                        const p = porId.get(r.producto_id);

                        return (
                            <div
                                key={r.producto_id}
                                className="flex flex-1 items-end justify-center gap-1"
                                title={`${p?.nombre}: stock ${fmt(r.stock)} · vendido ${fmt(r.ventas)} cajones`}
                            >
                                <span
                                    className="w-5 rounded-t bg-borde"
                                    style={{
                                        height: Math.max(
                                            2,
                                            (Math.max(0, r.stock) / max) * ALTO,
                                        ),
                                    }}
                                />
                                <span
                                    className="w-5 rounded-t bg-verde"
                                    style={{
                                        height: Math.max(
                                            2,
                                            (r.ventas / max) * ALTO,
                                        ),
                                    }}
                                />
                            </div>
                        );
                    })}
                </div>
                <div className="mt-3 flex">
                    {filas.map((r) => {
                        const p = porId.get(r.producto_id);

                        return (
                            <div
                                key={r.producto_id}
                                className="flex flex-1 justify-center"
                            >
                                {p && (
                                    <Chip
                                        codigo={p.codigo}
                                        categoria={p.categoria}
                                        className="h-7 min-w-10 text-[12px] leading-4"
                                    />
                                )}
                            </div>
                        );
                    })}
                </div>
                <p className="mt-3 text-[13px] leading-[17px] text-tinta-2">
                    Barras grises: stock actual · barras verdes: lo que ya está
                    vendido {deManana ? 'para mañana' : 'en el período'}.
                </p>
            </Tarjeta>

            <Tarjeta className="mt-6">
                <TarjetaTitulo
                    titulo="Detalle por producto"
                    bajada={`Stock actual comparado con lo vendido ${deManana ? 'para mañana' : 'en el período'}, en pallets y cajones`}
                />
                <div className="overflow-x-auto">
                    <table className="w-full text-[14px] text-tinta">
                        <thead className="bg-cabecera text-[11px] leading-[14px] font-semibold tracking-[0.04em] text-tinta-3 uppercase">
                            <tr className="h-7">
                                <th
                                    rowSpan={2}
                                    className="w-[24.91%] border-b border-linea pr-2 pl-4 text-left font-semibold"
                                >
                                    Producto
                                </th>
                                {['Stock actual', ventasDe, 'Sobrante'].map(
                                    (g) => (
                                        <th
                                            key={g}
                                            colSpan={2}
                                            className="border-b border-l border-linea pr-2 pl-4 font-semibold"
                                        >
                                            {g}
                                        </th>
                                    ),
                                )}
                            </tr>
                            <tr className="h-7 text-tinta-3/80">
                                {[0, 1, 2].flatMap((g) => [
                                    <th
                                        key={`${g}p`}
                                        className="w-[12.51%] border-b border-l border-linea pr-2 text-right font-semibold"
                                    >
                                        Pallets
                                    </th>,
                                    <th
                                        key={`${g}c`}
                                        className="w-[12.51%] border-b border-linea pr-2 text-right font-semibold"
                                    >
                                        Cajones
                                    </th>,
                                ])}
                            </tr>
                        </thead>
                        <tbody>
                            {filas.map((r) => {
                                const p = porId.get(r.producto_id);
                                const cpp = p?.cajones_por_pallet ?? null;
                                const st = desglose(r.stock, cpp);
                                const ve = desglose(r.ventas, cpp);
                                const so = desglose(r.stock - r.ventas, cpp);
                                const celda = (
                                    n: number,
                                    borde = false,
                                    fuerte = false,
                                ) => (
                                    <td
                                        className={cn(
                                            'pr-2 text-right leading-[18px] tabular-nums',
                                            fuerte
                                                ? 'font-bold'
                                                : 'font-semibold',
                                            borde && 'border-l border-linea',
                                            n < 0 && 'text-red-700',
                                        )}
                                    >
                                        {n < 0 ? `−${fmt(-n)}` : fmt(n || 0)}
                                    </td>
                                );

                                return (
                                    <tr
                                        key={r.producto_id}
                                        className="h-16 border-b border-linea-suave"
                                    >
                                        <td className="pr-2 pl-4">
                                            <span className="flex items-center gap-3">
                                                {p && (
                                                    <Chip
                                                        codigo={p.codigo}
                                                        categoria={p.categoria}
                                                    />
                                                )}
                                                <span>
                                                    <span className="block leading-[18px] font-semibold">
                                                        {p?.nombre}
                                                    </span>
                                                    <span className="mt-0.5 block text-[12px] leading-4 text-tinta-2">
                                                        {p?.descripcion}
                                                    </span>
                                                </span>
                                            </span>
                                        </td>
                                        {celda(st.pallets, true)}
                                        {celda(st.cajones)}
                                        {celda(ve.pallets, true)}
                                        {celda(ve.cajones)}
                                        {celda(so.pallets, true, true)}
                                        {celda(so.cajones, false, true)}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                <Pie
                    izquierda={`Mostrando ${filas.length} productos`}
                    derecha={`Total en stock: ${palletsYCajones(suma('stock'))} · ${ventasDe}: ${palletsYCajones(suma('ventas'))}`}
                />
            </Tarjeta>
        </>
    );
}
