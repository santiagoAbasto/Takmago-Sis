import { Head } from '@inertiajs/react';
import { Icono } from '@/components/takmago/icono';
import type { NombreIcono } from '@/components/takmago/icono';
import {
    Chip,
    Cifra,
    Encabezado,
    FechaFiltro,
    Pie,
    Segmento,
    SelectFiltro,
    Sigla,
    Tabla,
    Tarjeta,
    TarjetaTitulo,
    Td,
    Th,
    opcionesDeposito,
    useFiltros,
} from '@/components/takmago/ui';
import type { Cantidad, Deposito, Producto } from '@/lib/avicola';
import {
    desglose,
    fechaCorta,
    fechaLarga,
    fmt,
    palletsYCajones,
    plural,
    porcentaje,
    resumen,
    sumarDias,
} from '@/lib/avicola';
import { cn } from '@/lib/utils';
import avicola from '@/routes/avicola';

type Filtros = {
    deposito: number | null;
    dep_pedidos: number | null;
    dep_ventas: number | null;
    desde: string;
    hasta: string;
    periodo: 'semana' | 'mes';
};
type PorVencer = {
    producto_id: number;
    desde: string;
    dias: number;
    cajones: number;
};
type ClienteFila = {
    id: number;
    nombre: string;
    tipo: string | null;
    pedidos: number;
    cajones: number;
};
type Vendido = { producto_id: number; cajones: number; pedidos: number };

type Props = {
    filtros: Filtros;
    hoy: string;
    actualizado: string;
    productos: Producto[];
    depositos: Deposito[];
    produccion: Record<'manana' | 'tarde' | 'hoy' | 'semana', Cantidad[]>;
    porVencer: PorVencer[];
    clientes: ClienteFila[];
    vendidos: {
        desde: string;
        hasta: string;
        pedidos: number;
        items: Vendido[];
    };
};

/** Lotes con más de este número de días en depósito se marcan en rojo; los demás "por vencer" en ámbar. */
const DIAS_ROJO = 4;

function Resumen({
    icono,
    titulo,
    items,
    productos,
}: {
    icono: NombreIcono;
    titulo: string;
    items: Cantidad[];
    productos: Producto[];
}) {
    const r = resumen(items, productos);

    return (
        <Tarjeta className="flex h-[129px] flex-col gap-2 px-6 py-5">
            <p className="flex h-[18px] items-center gap-2 text-[13px] leading-[17px] font-medium text-tinta-2">
                <Icono nombre={icono} size={18} className="text-tinta-2" />
                {titulo}
            </p>
            <p className="flex items-baseline gap-1.5">
                <span className="text-[28px] leading-9 font-bold text-tinta">
                    {fmt(r.pallets)}
                </span>
                <span className="text-[15px] leading-5 font-medium text-grafito">
                    {r.pallets === 1 ? 'pallet' : 'pallets'}
                </span>
            </p>
            <p className="text-[13px] leading-[17px] text-tinta-2">
                + {plural(r.cajones, 'cajón', 'cajones')} ·{' '}
                {plural(r.total, 'cajón', 'cajones')} en total
            </p>
        </Tarjeta>
    );
}

function Leyenda({ color, texto }: { color: string; texto: string }) {
    return (
        <span className="flex items-center gap-1.5 text-[12px] leading-4 font-medium">
            <span className={cn('size-2.5 rounded-[3px]', color)} />
            {texto}
        </span>
    );
}

function Barras({
    items,
    productos,
}: {
    items: Vendido[];
    productos: Map<number, Producto>;
}) {
    const max = Math.max(1, ...items.map((i) => Number(i.cajones)));

    if (!items.length) {
        return (
            <p className="py-16 text-center text-[13px] text-tinta-2">
                No hay pedidos en este período.
            </p>
        );
    }

    return (
        <div>
            <div className="flex h-40 items-end border-b border-linea">
                {items.map((i) => (
                    <div
                        key={i.producto_id}
                        className="flex flex-1 flex-col items-center justify-end gap-1.5"
                    >
                        <span className="text-[12px] leading-4 font-semibold text-tinta">
                            {fmt(Number(i.cajones))}
                        </span>
                        <span
                            className="w-8 rounded-t-md bg-verde"
                            style={{
                                height: `${Math.max(4, (Number(i.cajones) / max) * 130)}px`,
                            }}
                            title={`${productos.get(i.producto_id)?.nombre}: ${fmt(Number(i.cajones))} cajones`}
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
                            className="flex flex-1 justify-center"
                        >
                            {p && (
                                <Chip
                                    codigo={p.codigo}
                                    categoria={p.categoria}
                                    className="h-[22px] min-w-[34px] rounded-md text-[11px]"
                                />
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

export default function Dashboard(props: Props) {
    const { filtros, hoy, productos, vendidos } = props;
    const porId = new Map(productos.map((p) => [p.id, p]));
    const filtrar = useFiltros(avicola.dashboard.url(), filtros);
    const manana = sumarDias(hoy, 1);
    const dia =
        filtros.desde === filtros.hasta && [hoy, manana].includes(filtros.desde)
            ? filtros.desde
            : '';
    const totalPedidos = props.clientes.reduce(
        (a, c) => a + Number(c.pedidos),
        0,
    );
    const totalCajones = props.clientes.reduce(
        (a, c) => a + Number(c.cajones),
        0,
    );
    const totalVendido = vendidos.items.reduce(
        (a, i) => a + Number(i.cajones),
        0,
    );
    const top = vendidos.items[0];
    const unidades = (cajones: number, p?: Producto) =>
        palletsYCajones(desglose(cajones, p?.cajones_por_pallet ?? null));

    return (
        <>
            <Head title="Dashboard" />
            <Encabezado
                titulo="Dashboard"
                bajada={`${fechaLarga(hoy)} · así viene el galpón hoy`}
                acciones={
                    <>
                        <span className="mr-1 text-[13px] leading-[17px] text-tinta-2">
                            Actualizado hoy, {props.actualizado}
                        </span>
                        <SelectFiltro
                            etiqueta="Depósito"
                            valor={String(filtros.deposito ?? '')}
                            opciones={opcionesDeposito(props.depositos)}
                            onChange={(v) => filtrar({ deposito: v })}
                            className="w-[260px]"
                        />
                    </>
                }
            />

            <h2 className="mt-6 text-[18px] leading-6 font-semibold text-tinta">
                Producción de huevos
            </h2>
            <div className="mt-6 grid grid-cols-4 gap-6">
                <Resumen
                    icono="pallet"
                    titulo="Turno mañana · hoy"
                    items={props.produccion.manana}
                    productos={productos}
                />
                <Resumen
                    icono="pallet"
                    titulo="Turno tarde · hoy"
                    items={props.produccion.tarde}
                    productos={productos}
                />
                <Resumen
                    icono="pallet"
                    titulo="Total de hoy"
                    items={props.produccion.hoy}
                    productos={productos}
                />
                <Resumen
                    icono="calendario"
                    titulo="Esta semana"
                    items={props.produccion.semana}
                    productos={productos}
                />
            </div>

            <Tarjeta className="mt-6 p-6">
                <TarjetaTitulo
                    sinRelleno
                    titulo="Productos por vencer"
                    bajada="Stock que lleva varios días en depósito. Conviene despachar primero lo más viejo."
                    acciones={
                        <span className="flex gap-4 self-start text-tinta-2">
                            <Leyenda
                                color="bg-amber-700"
                                texto="3 a 4 días en stock"
                            />
                            <Leyenda
                                color="bg-red-700"
                                texto="Más de 4 días en stock"
                            />
                        </span>
                    }
                />
                {props.porVencer.length ? (
                    <div className="mt-4 grid grid-cols-3 gap-4">
                        {props.porVencer.map((v) => {
                            const p = porId.get(Number(v.producto_id));
                            const rojo = v.dias > DIAS_ROJO;

                            return (
                                <div
                                    key={v.producto_id}
                                    className={cn(
                                        'flex h-[54px] items-center gap-3 rounded-[10px] border-l-4 pr-4 pl-3',
                                        rojo
                                            ? 'border-red-700 bg-red-100'
                                            : 'border-amber-700 bg-amber-100',
                                    )}
                                >
                                    <span
                                        className={cn(
                                            'inline-flex h-8 min-w-10 items-center justify-center rounded-md bg-white px-1 text-[12px] leading-[15px] font-bold',
                                            rojo
                                                ? 'text-red-700'
                                                : 'text-amber-700',
                                        )}
                                    >
                                        {p?.codigo}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-[14px] leading-[17px] font-semibold text-tinta">
                                            {p?.nombre}
                                        </span>
                                        <span
                                            className={cn(
                                                'mt-0.5 block text-[12px] leading-[15px]',
                                                rojo
                                                    ? 'text-red-700'
                                                    : 'text-amber-700',
                                            )}
                                        >
                                            Desde {fechaCorta(v.desde)} ·{' '}
                                            {plural(v.dias, 'día', 'días')} en
                                            stock
                                        </span>
                                    </span>
                                    <span className="text-[14px] leading-[17px] font-semibold whitespace-nowrap text-tinta">
                                        {unidades(Number(v.cajones), p)}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <p className="mt-4 text-[14px] text-tinta-2">
                        No hay stock con más de 3 días en depósito.
                    </p>
                )}
            </Tarjeta>

            <Tarjeta className="mt-6">
                <TarjetaTitulo
                    titulo="Pedidos"
                    bajada={`Del ${fechaCorta(filtros.desde)} al ${fechaCorta(filtros.hasta)} · pedidos de cada cliente por depósito`}
                    acciones={
                        <>
                            <Segmento
                                valor={
                                    dia === hoy
                                        ? 'hoy'
                                        : dia === manana
                                          ? 'manana'
                                          : ''
                                }
                                opciones={[
                                    { valor: 'hoy', label: 'Hoy' },
                                    { valor: 'manana', label: 'Mañana' },
                                ]}
                                onChange={(v) => {
                                    const f = v === 'hoy' ? hoy : manana;
                                    filtrar({ desde: f, hasta: f });
                                }}
                            />
                            <FechaFiltro
                                etiqueta="Desde"
                                valor={filtros.desde}
                                onChange={(v) => filtrar({ desde: v })}
                            />
                            <FechaFiltro
                                etiqueta="Hasta"
                                valor={filtros.hasta}
                                onChange={(v) => filtrar({ hasta: v })}
                            />
                            <SelectFiltro
                                etiqueta="Depósitos"
                                valor={String(filtros.dep_pedidos ?? '')}
                                opciones={opcionesDeposito(props.depositos)}
                                onChange={(v) => filtrar({ dep_pedidos: v })}
                                className="w-[220px]"
                            />
                        </>
                    }
                />
                <Tabla>
                    <thead>
                        <tr>
                            <Th className="w-[400px]">Cliente</Th>
                            <Th className="w-[170px]">Pedidos</Th>
                            <Th className="w-[170px]">Cajones</Th>
                            <Th className="w-[170px]">% del total</Th>
                            <Th />
                        </tr>
                    </thead>
                    <tbody>
                        {props.clientes.map((c) => (
                            <tr key={c.id}>
                                <Td>
                                    <span className="flex items-center gap-3">
                                        <Sigla texto={c.nombre} />
                                        <span>
                                            <span className="block font-semibold">
                                                {c.nombre}
                                            </span>
                                            <span className="mt-0.5 block text-[12px] leading-4 text-tinta-2">
                                                {c.tipo}
                                            </span>
                                        </span>
                                    </span>
                                </Td>
                                <Td>
                                    <Cifra
                                        valor={Number(c.pedidos)}
                                        unidad={
                                            Number(c.pedidos) === 1
                                                ? 'pedido'
                                                : 'pedidos'
                                        }
                                    />
                                </Td>
                                <Td>
                                    <Cifra
                                        valor={Number(c.cajones)}
                                        unidad={
                                            Number(c.cajones) === 1
                                                ? 'cajón'
                                                : 'cajones'
                                        }
                                    />
                                </Td>
                                <Td className="font-semibold">
                                    {porcentaje(
                                        Number(c.cajones),
                                        totalCajones,
                                    )}
                                </Td>
                                <Td />
                            </tr>
                        ))}
                        {!props.clientes.length && (
                            <tr>
                                <Td
                                    colSpan={5}
                                    className="text-center text-[13px] text-tinta-2"
                                >
                                    No hay pedidos para estas fechas.
                                </Td>
                            </tr>
                        )}
                    </tbody>
                </Tabla>
                <Pie
                    izquierda={`Mostrando ${plural(props.clientes.length, 'cliente', 'clientes')}`}
                    derecha={`Total: ${plural(totalPedidos, 'pedido', 'pedidos')} · ${plural(totalCajones, 'cajón', 'cajones')}`}
                />
            </Tarjeta>

            <Tarjeta className="mt-6 p-6">
                <TarjetaTitulo
                    sinRelleno
                    titulo="Artículos vendidos"
                    bajada={`Del ${fechaCorta(vendidos.desde)} al ${fechaCorta(vendidos.hasta)} · cajones vendidos por artículo`}
                    acciones={
                        <>
                            <Segmento
                                valor={filtros.periodo}
                                opciones={[
                                    { valor: 'semana', label: 'Por semana' },
                                    { valor: 'mes', label: 'Por mes' },
                                ]}
                                onChange={(v) => filtrar({ periodo: v })}
                            />
                            <SelectFiltro
                                etiqueta="Unidad de negocio"
                                valor={String(filtros.dep_ventas ?? '')}
                                opciones={opcionesDeposito(
                                    props.depositos,
                                    'Todas',
                                )}
                                onChange={(v) => filtrar({ dep_ventas: v })}
                                className="w-[300px]"
                            />
                        </>
                    }
                />
                <div className="mt-3">
                    <Barras items={vendidos.items} productos={porId} />
                </div>
                {top && (
                    <p className="mt-3 text-[13px] leading-[17px] text-tinta-2">
                        Más vendido:{' '}
                        {porId.get(Number(top.producto_id))?.nombre} con{' '}
                        {plural(Number(top.cajones), 'cajón', 'cajones')} (
                        {porcentaje(Number(top.cajones), totalVendido)}) ·
                        Total: {plural(totalVendido, 'cajón', 'cajones')}{' '}
                        vendidos en{' '}
                        {plural(vendidos.pedidos, 'pedido', 'pedidos')}
                    </p>
                )}
            </Tarjeta>
        </>
    );
}
