import { Head, router } from '@inertiajs/react';
import { useState } from 'react';
import { TablaAjustes } from '@/components/takmago/ajuste';
import type { Ajuste } from '@/components/takmago/ajuste';
import { TarjetaCifra } from '@/components/takmago/dashboard';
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
import { equivalencias, nombre, partir, useSistema } from '@/lib/sistema';
import type { Producto } from '@/lib/takmago';
import {
    desglose,
    etiquetaProducto,
    diaSemana,
    fecha,
    fmt,
    hoyISO,
    palletsYCajones,
    plural,
    sumarDias,
} from '@/lib/takmago';
import { cn } from '@/lib/utils';
import ajustesStock from '@/routes/sistema/ajustes';
import reporte from '@/routes/sistema/reporte';

type Fila = {
    producto_id: number;
    stock: number;
    ventas: number;
    /** Vendido para mañana (Recyclamen compara el stock con esto en la vista diaria). */
    manana: number;
};
type Vista = 'diaria' | 'mensual';
type Filtros = {
    desde: string;
    hasta: string;
    producto: number | null;
    vista?: Vista;
};
type Resumen = {
    vendido: number;
    pedidos: number;
    producido: number;
    stock: number;
    manana: number;
    pedidosManana: number;
};

type Props = {
    filtros: Filtros;
    filas: Fila[];
    productos: Producto[];
    manana: string;
    resumen: Resumen;
    /** null: el rol no ve los ajustes. */
    ajustes: { desde: string; hasta: string; filas: Ajuste[] } | null;
};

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
        <Campo label={label} className="w-full sm:w-[220px]">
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

/**
 * Avícola compara el stock con lo vendido en las fechas elegidas (vencen rápido: se decide el precio).
 * Recyclamen muestra los resultados del período y compara el stock con lo vendido para mañana (vista diaria)
 * o en el período (mensual), en pallets, paquetes y unidades.
 */
export default function Reporte(props: Props) {
    const sistema = useSistema();

    return (
        <>
            {sistema.unidades.cuenta === 'unidad' ? (
                <ReporteUnidades {...props} />
            ) : (
                <ReportePallets {...props} />
            )}
            {props.ajustes && <TarjetaAjustes {...props.ajustes} />}
        </>
    );
}

/** Los últimos ajustes manuales del período, con quién los hizo y por qué; el resto está en Ajustes de stock. */
function TarjetaAjustes({
    desde,
    hasta,
    filas,
}: NonNullable<Props['ajustes']>) {
    return (
        <Tarjeta className="mt-6">
            <TarjetaTitulo
                titulo="Ajustes manuales de stock"
                bajada={`${plural(filas.length, 'ajuste', 'ajustes')} del ${fecha(desde)} al ${fecha(hasta)}${filas.length > 10 ? ' · se muestran los últimos 10' : ''}`}
                acciones={
                    <Boton
                        variante="secundario"
                        href={ajustesStock.index.url(
                            {},
                            { query: { desde, hasta } },
                        )}
                    >
                        Ver todos
                    </Boton>
                }
            />
            <TablaAjustes ajustes={filas.slice(0, 10)} />
        </Tarjeta>
    );
}

function ReportePallets({ filtros, filas, productos }: Props) {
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
                        href={reporte.export.url(
                            {},
                            {
                                query: {
                                    desde: filtros.desde,
                                    hasta: filtros.hasta,
                                    ...(filtros.producto
                                        ? { producto: filtros.producto }
                                        : {}),
                                },
                            },
                        )}
                        descarga
                    >
                        Exportar reporte
                    </Boton>
                }
            />

            <Tarjeta className="mt-6 flex flex-wrap items-end gap-4 px-6 py-5">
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
                <Campo label="Producto" className="w-full sm:w-[260px]">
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

/** Días entre dos fechas 'YYYY-MM-DD', contando ambas. */
function dias(desde: string, hasta: string) {
    const [a, b] = [desde, hasta].map((d) => {
        const [y, m, dd] = d.split('-').map(Number);

        return Date.UTC(y, m - 1, dd);
    });

    return Math.round((b - a) / 86_400_000) + 1;
}

function ReporteUnidades({
    filtros,
    filas,
    productos,
    manana,
    resumen,
}: Props) {
    const sistema = useSistema();
    const porId = new Map(productos.map((p) => [p.id, p]));
    const [f, setF] = useState<Filtros>({
        ...filtros,
        vista: filtros.vista ?? 'diaria',
    });
    const diaria = (filtros.vista ?? 'diaria') === 'diaria';
    const [, bultos] = sistema.unidades.bulto;
    const [, unidades] = sistema.unidades.unidad;
    const maples = sistema.unidades.producto;
    // Lo vendido contra lo que se compara el stock: para mañana o en el período.
    const vendido = (r: Fila) => (diaria ? r.manana : r.ventas);
    const ventasDe = diaria ? 'Ventas de mañana' : 'Ventas del período';

    /** Suma de varias filas partida por producto: bultos enteros + sueltas. */
    const partes = (valor: (r: Fila) => number) =>
        filas.reduce(
            (acc, r) => {
                const p = partir(sistema, valor(r), porId.get(r.producto_id));
                const porPallet =
                    porId.get(r.producto_id)?.cajones_por_pallet ?? 0;

                return {
                    bultos: acc.bultos + p.bultos + p.pallets * porPallet,
                    unidades: acc.unidades + p.unidades,
                    total: acc.total + valor(r),
                };
            },
            { bultos: 0, unidades: 0, total: 0 },
        );
    const enBultos = (r: Fila, valor: number) =>
        Math.trunc(valor / (porId.get(r.producto_id)?.maples_por_cajon || 1));
    const porBulto =
        productos.find((p) => p.maples_por_cajon)?.maples_por_cajon ?? 1;
    const porPallet =
        porBulto *
        (productos.find((p) => p.cajones_por_pallet)?.cajones_por_pallet ?? 0);

    /** "3 pallets y 1 paquete (10.625 unidades)": así cierra el pie del detalle. */
    const total = (n: number) => {
        const pallets = porPallet ? Math.trunc(n / porPallet) : 0;
        const resto = Math.trunc((n - pallets * porPallet) / porBulto);

        return `${plural(pallets, 'pallet', 'pallets')} y ${fmt(resto)} ${nombre(sistema, 'bulto', resto)} (${fmt(n)} ${unidades})`;
    };

    const st = partes((r) => r.stock);
    const ve = partes((r) => r.ventas);
    const ma = partes((r) => r.manana);
    const max = Math.max(
        1,
        ...filas.flatMap((r) => [
            enBultos(r, Math.max(0, r.stock)),
            enBultos(r, vendido(r)),
        ]),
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

    const cambiarVista = (vista: Vista) => {
        setF({ ...f, vista });
        aplicar({ vista });
    };

    const kpis = [
        {
            icono: 'pedidos' as const,
            titulo: 'Vendido en el período',
            valor: ve.bultos,
            detalle: `${fmt(ve.total)} ${maples} · ${plural(resumen.pedidos, 'pedido', 'pedidos')}`,
        },
        {
            icono: 'dashboard' as const,
            titulo: 'Producido en el período',
            valor: Math.trunc(resumen.producido / porBulto),
            detalle: `${fmt(resumen.producido)} ${maples}`,
        },
        {
            icono: 'stock' as const,
            titulo: 'Stock actual',
            valor: st.bultos,
            detalle: `${st.unidades ? `+ ${fmt(st.unidades)} ${unidades} · ` : ''}${fmt(st.total)} ${maples}`,
        },
        {
            icono: 'camion' as const,
            titulo: 'Pedidos para mañana',
            valor: ma.bultos,
            detalle: `${fmt(ma.total)} ${maples} · ${plural(resumen.pedidosManana, 'pedido', 'pedidos')}`,
        },
    ];

    return (
        <>
            <Head title="Reporte" />
            <Encabezado
                titulo="Reporte"
                bajada={`Ventas vs stock para planificar la producción de ${maples}`}
                accionesAbajo
                acciones={
                    <Boton
                        variante="secundario"
                        icono="reporte"
                        href={reporte.export.url(
                            {},
                            {
                                query: {
                                    desde: filtros.desde,
                                    hasta: filtros.hasta,
                                    vista: filtros.vista ?? 'diaria',
                                    ...(filtros.producto
                                        ? { producto: filtros.producto }
                                        : {}),
                                },
                            },
                        )}
                        descarga
                    >
                        Exportar reporte
                    </Boton>
                }
            />

            <Tarjeta className="mt-6 flex flex-wrap items-end gap-4 px-6 py-5">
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
                <Campo label="Producto" className="w-full sm:w-[217px]">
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
                        valor={f.vista ?? 'diaria'}
                        opciones={[
                            { valor: 'diaria', label: 'Diaria' },
                            { valor: 'mensual', label: 'Mensual' },
                        ]}
                        onChange={(vista) => setF({ ...f, vista })}
                    />
                </div>
                <Boton
                    icono="check"
                    className="sm:ml-auto"
                    onClick={() => aplicar()}
                >
                    Aplicar filtros
                </Boton>
            </Tarjeta>

            <h2 className="mt-6 text-[18px] leading-6 font-semibold text-tinta">
                Resultados generales
            </h2>
            <p className="mt-1 text-[14px] leading-[18px] text-tinta-2">
                Del {fecha(filtros.desde)} al {fecha(filtros.hasta)} ·{' '}
                {plural(dias(filtros.desde, filtros.hasta), 'día', 'días')}
            </p>
            <div className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">
                {kpis.map((k) => (
                    <TarjetaCifra
                        key={k.titulo}
                        icono={k.icono}
                        titulo={k.titulo}
                        valor={k.valor}
                        unidad={nombre(sistema, 'bulto', k.valor)}
                        detalle={k.detalle}
                    />
                ))}
            </div>

            <Tarjeta className="mt-6 p-6">
                <TarjetaTitulo
                    sinRelleno
                    titulo={`${ventasDe} vs stock actual`}
                    bajada={
                        diaria
                            ? `Pedidos cargados para el ${diaSemana(manana).toLowerCase()} ${fecha(manana)} comparados con el stock de hoy · en ${bultos}`
                            : `Pedidos con entrega del ${fecha(filtros.desde)} al ${fecha(filtros.hasta)} comparados con el stock de hoy · en ${bultos}`
                    }
                    acciones={
                        <span className="flex flex-wrap items-center gap-x-6 gap-y-3">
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
                                valor={f.vista ?? 'diaria'}
                                opciones={[
                                    { valor: 'diaria', label: 'Diario' },
                                    { valor: 'mensual', label: 'Mensual' },
                                ]}
                                onChange={cambiarVista}
                            />
                        </span>
                    }
                />
                <div className="overflow-x-auto">
                    <div className="min-w-[560px]">
                        <div className="mt-3 flex h-[224px] items-end border-b border-linea">
                            {filas.map((r) => {
                                const p = porId.get(r.producto_id);
                                const stock = enBultos(r, Math.max(0, r.stock));
                                const venta = enBultos(r, vendido(r));

                                return (
                                    <div
                                        key={r.producto_id}
                                        className="flex flex-1 items-end justify-center gap-1"
                                        title={`${p?.nombre}: stock ${fmt(stock)} · vendido ${fmt(venta)} ${bultos}`}
                                    >
                                        <span
                                            className="w-5 rounded-t bg-borde"
                                            style={{
                                                height: Math.max(
                                                    2,
                                                    (stock / max) * ALTO,
                                                ),
                                            }}
                                        />
                                        <span
                                            className="w-5 rounded-t bg-verde"
                                            style={{
                                                height: Math.max(
                                                    2,
                                                    (venta / max) * ALTO,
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
                                        className="flex flex-1 flex-col items-center gap-1.5"
                                    >
                                        {p && (
                                            <>
                                                <Chip
                                                    codigo={etiquetaProducto(p)}
                                                    categoria={p.categoria}
                                                    className="h-7 min-w-10 text-[12px] leading-4"
                                                />
                                                <span className="text-[11px] leading-[14px] text-tinta-2">
                                                    {sistema.categorias[
                                                        p.categoria
                                                    ] ?? ''}
                                                </span>
                                            </>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
                <p className="mt-3 text-[13px] leading-[17px] text-tinta-2">
                    Barras grises: stock actual · barras verdes: lo que ya está
                    vendido {diaria ? 'para mañana' : 'en el período'}.
                </p>
            </Tarjeta>

            <Tarjeta className="mt-6">
                <TarjetaTitulo
                    titulo="Detalle por producto"
                    bajada={`Stock actual comparado con lo vendido ${diaria ? 'para mañana' : 'en el período'}, en pallets, ${bultos} y ${unidades}`}
                />
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[900px] text-[14px] text-tinta">
                        <thead className="bg-cabecera text-[11px] leading-[14px] font-semibold tracking-[0.04em] text-tinta-3 uppercase">
                            <tr className="h-7">
                                <th
                                    rowSpan={2}
                                    className="w-[25%] border-b border-linea pr-2 pl-4 text-left font-semibold"
                                >
                                    Producto
                                </th>
                                {['Stock actual', ventasDe, 'Sobrante'].map(
                                    (g) => (
                                        <th
                                            key={g}
                                            colSpan={3}
                                            className="border-b border-l border-linea pr-2 pl-4 font-semibold"
                                        >
                                            {g}
                                        </th>
                                    ),
                                )}
                            </tr>
                            <tr className="h-7 text-tinta-3/80">
                                {[0, 1, 2].flatMap((g) =>
                                    ['Pallets', bultos, unidades].map(
                                        (c, i) => (
                                            <th
                                                key={`${g}${c}`}
                                                className={cn(
                                                    'w-[8.33%] border-b border-linea pr-8 text-right font-semibold',
                                                    i === 0 && 'border-l',
                                                )}
                                            >
                                                {c}
                                            </th>
                                        ),
                                    ),
                                )}
                            </tr>
                        </thead>
                        <tbody>
                            {filas.map((r) => {
                                const p = porId.get(r.producto_id);
                                const grupos = [
                                    equivalencias(sistema, r.stock, p),
                                    equivalencias(sistema, vendido(r), p),
                                    equivalencias(
                                        sistema,
                                        r.stock - vendido(r),
                                        p,
                                    ),
                                ];

                                return (
                                    <tr
                                        key={r.producto_id}
                                        className="h-[53px] border-b border-linea-suave"
                                    >
                                        <td className="pr-2 pl-4">
                                            <span className="flex items-center gap-3">
                                                {p && (
                                                    <Chip
                                                        codigo={etiquetaProducto(
                                                            p,
                                                        )}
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
                                        {grupos.flatMap((g, gi) =>
                                            [
                                                g.pallets,
                                                g.bultos,
                                                g.unidades,
                                            ].map((n, i) => (
                                                <td
                                                    key={`${gi}${i}`}
                                                    className={cn(
                                                        'pr-8 text-right leading-[18px] font-semibold tabular-nums',
                                                        i === 0 &&
                                                            'border-l border-linea',
                                                        n < 0 && 'text-red-700',
                                                    )}
                                                >
                                                    {n < 0
                                                        ? `−${fmt(-n)}`
                                                        : fmt(n || 0)}
                                                </td>
                                            )),
                                        )}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                <Pie
                    izquierda={`Mostrando ${plural(filas.length, 'producto', 'productos')}`}
                    derecha={`Total en stock: ${total(st.total)} · ${ventasDe}: ${total(diaria ? ma.total : ve.total)}`}
                />
            </Tarjeta>
        </>
    );
}
