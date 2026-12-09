import { Head } from '@inertiajs/react';
import {
    Aviso,
    Barras,
    Leyenda,
    TarjetaCifra,
} from '@/components/takmago/dashboard';
import {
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
import { cantidadInsumo, nombre, sumar, useSistema } from '@/lib/sistema';
import type { Sistema } from '@/lib/sistema';
import type { Cantidad, Deposito, Producto } from '@/lib/takmago';
import {
    aFecha,
    fechaCorta,
    fechaLarga,
    fmt,
    plural,
    porcentaje,
    sumarDias,
} from '@/lib/takmago';
import { dashboard } from '@/routes/sistema';

type Filtros = {
    deposito: number | null;
    desde: string;
    hasta: string;
    periodo: 'semana' | 'mes';
    tipo_ventas: string | null;
};
type InsumoBajo = {
    id: number;
    codigo: string;
    nombre: string;
    categoria: string;
    unidad: string;
    cantidad: number | null;
    estado: 'sin_stock' | 'bajo';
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
    produccion: Record<string, Cantidad[]>;
    insumosBajos: InsumoBajo[];
    tiposCliente: string[];
    clientes: ClienteFila[];
    vendidos: {
        desde: string;
        hasta: string;
        pedidos: number;
        items: Vendido[];
    };
};

/**
 * Unidades por paquete más común entre los productos: los totales por cliente llegan en unidades sin separar
 * por producto (en Recyclamen todos los maples vienen en paquetes de 125).
 */
function unidadesPorBulto(productos: Producto[]) {
    const cuenta = new Map<number, number>();

    for (const p of productos) {
        if (p.maples_por_cajon) {
            cuenta.set(
                p.maples_por_cajon,
                (cuenta.get(p.maples_por_cajon) ?? 0) + 1,
            );
        }
    }

    return [...cuenta].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 1;
}

/** "Semana del 02/11 al 08/11" si el rango es una semana de lunes a domingo; si no, "Del … al …". */
function rango(desde: string, hasta: string) {
    const semana =
        aFecha(desde).getDay() === 1 && sumarDias(desde, 6) === hasta;

    return `${semana ? 'Semana del' : 'Del'} ${fechaCorta(desde)} al ${fechaCorta(hasta)}`;
}

function Produccion({
    sistema,
    titulo,
    items,
    productos,
}: {
    sistema: Sistema;
    titulo: string;
    items: Cantidad[];
    productos: Producto[];
}) {
    const r = sumar(sistema, items, productos, { pallets: false });

    return (
        <TarjetaCifra
            icono="pallet"
            titulo={`Maples · ${titulo}`}
            valor={r.bultos}
            unidad={nombre(sistema, 'bulto', r.bultos)}
            detalle={
                <>
                    {r.unidades > 0 &&
                        `+ ${plural(r.unidades, 'suelta', 'sueltas')} · `}
                    {fmt(r.total)} {sistema.unidades.producto}
                </>
            }
        />
    );
}

export default function Dashboard(props: Props) {
    const { filtros, hoy, productos, vendidos } = props;
    const sistema = useSistema();
    const porId = new Map(productos.map((p) => [p.id, p]));
    const filtrar = useFiltros(dashboard.url(), filtros);
    const manana = sumarDias(hoy, 1);
    const dia =
        filtros.desde === filtros.hasta && [hoy, manana].includes(filtros.desde)
            ? filtros.desde
            : '';
    const porBulto = unidadesPorBulto(productos);
    const bultos = (unidades: number) => Math.floor(unidades / porBulto);
    const [, paquetes] = sistema.unidades.bulto;

    const totalPedidos = props.clientes.reduce(
        (a, c) => a + Number(c.pedidos),
        0,
    );
    const totalUnidades = props.clientes.reduce(
        (a, c) => a + Number(c.cajones),
        0,
    );
    // Lo vendido por artículo se cuenta en paquetes de cada producto.
    const barras = vendidos.items.map((i) => ({
        producto_id: Number(i.producto_id),
        valor: Math.floor(
            Number(i.cajones) /
                (porId.get(Number(i.producto_id))?.maples_por_cajon ||
                    porBulto),
        ),
    }));
    const totalVendido = barras.reduce((a, b) => a + b.valor, 0);
    const top = barras[0];
    const unidadNegocio = filtros.tipo_ventas
        ? `en ${filtros.tipo_ventas.toLowerCase()}`
        : 'en todas las unidades de negocio';

    return (
        <>
            <Head title="Dashboard" />
            <Encabezado
                titulo="Dashboard"
                bajada={`${fechaLarga(hoy)} · así viene el galpón hoy`}
                accionesAbajo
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
                            className="sm:w-[217px]"
                        />
                    </>
                }
            />

            <h2 className="mt-6 text-[18px] leading-6 font-semibold text-tinta">
                Producción de {sistema.unidades.producto}
            </h2>
            <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">
                {Object.entries(sistema.turnos).map(([turno, label]) => (
                    <Produccion
                        key={turno}
                        sistema={sistema}
                        titulo={`Turno ${label.toLowerCase()} · hoy`}
                        items={props.produccion[turno] ?? []}
                        productos={productos}
                    />
                ))}
                <Produccion
                    sistema={sistema}
                    titulo="Total de hoy"
                    items={props.produccion.hoy ?? []}
                    productos={productos}
                />
            </div>

            <Tarjeta className="mt-6 p-6">
                <TarjetaTitulo
                    sinRelleno
                    accionesArriba
                    titulo="Insumos sin stock"
                    bajada="Insumos que se quedaron sin stock o con poco stock. Conviene reponerlos antes del próximo turno."
                    acciones={
                        <span className="flex gap-4 text-tinta-2">
                            <Leyenda color="bg-amber-700" texto="Stock bajo" />
                            <Leyenda color="bg-red-700" texto="Sin stock" />
                        </span>
                    }
                />
                {props.insumosBajos.length ? (
                    <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                        {props.insumosBajos.map((i) => {
                            const sinStock = i.estado === 'sin_stock';

                            return (
                                <Aviso
                                    key={i.id}
                                    rojo={sinStock}
                                    sigla={i.codigo}
                                    nombre={i.nombre}
                                    detalle={`${i.categoria} · ${
                                        sinStock
                                            ? i.cantidad === null
                                                ? 'sin datos en la planilla'
                                                : 'se terminó'
                                            : 'queda poco'
                                    }`}
                                    cantidad={
                                        sinStock || i.cantidad === null
                                            ? 'Sin stock'
                                            : cantidadInsumo(
                                                  i.cantidad,
                                                  i.unidad,
                                              )
                                    }
                                />
                            );
                        })}
                    </div>
                ) : (
                    <p className="mt-4 text-[14px] text-tinta-2">
                        Todos los insumos tienen stock.
                    </p>
                )}
            </Tarjeta>

            <Tarjeta className="mt-6">
                <TarjetaTitulo
                    titulo="Pedidos"
                    bajada={`${rango(filtros.desde, filtros.hasta)} · pedidos de cada cliente en todas las unidades de negocio`}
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
                        </>
                    }
                />
                <Tabla>
                    <thead>
                        <tr>
                            <Th className="min-w-[260px]">Cliente</Th>
                            <Th className="w-[268px] text-right">Pedidos</Th>
                            <Th className="w-[268px] text-right">{paquetes}</Th>
                            <Th className="w-[268px] pr-8 text-right">
                                % del total
                            </Th>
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
                                <Td className="text-right font-semibold">
                                    {fmt(Number(c.pedidos))}
                                </Td>
                                <Td className="text-right font-semibold">
                                    {fmt(bultos(Number(c.cajones)))}
                                </Td>
                                <Td className="pr-8 text-right font-bold">
                                    {porcentaje(
                                        Number(c.cajones),
                                        totalUnidades,
                                    )}
                                </Td>
                            </tr>
                        ))}
                        {!props.clientes.length && (
                            <tr>
                                <Td
                                    colSpan={4}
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
                    derecha={`Total: ${plural(totalPedidos, 'pedido', 'pedidos')} · ${fmt(bultos(totalUnidades))} ${paquetes}`}
                />
            </Tarjeta>

            <Tarjeta className="mt-6 p-6">
                <TarjetaTitulo
                    sinRelleno
                    titulo="Artículos vendidos"
                    bajada={`${rango(vendidos.desde, vendidos.hasta)} · ${paquetes} de maples vendidos por artículo ${unidadNegocio}`}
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
                                valor={filtros.tipo_ventas ?? ''}
                                opciones={[
                                    { valor: '', label: 'Todas' },
                                    ...props.tiposCliente.map((t) => ({
                                        valor: t,
                                        label: t,
                                    })),
                                ]}
                                onChange={(v) => filtrar({ tipo_ventas: v })}
                                className="sm:w-[250px]"
                            />
                        </>
                    }
                />
                <div className="mt-3">
                    <Barras
                        items={barras}
                        productos={porId}
                        unidad={paquetes}
                        debajo={(p) => sistema.categorias[p.categoria] ?? ''}
                    />
                </div>
                {top && (
                    <p className="mt-3 text-[13px] leading-[17px] text-tinta-2">
                        Más vendido: {porId.get(top.producto_id)?.nombre} con{' '}
                        {fmt(top.valor)} {nombre(sistema, 'bulto', top.valor)} (
                        {porcentaje(top.valor, totalVendido)}) · Total:{' '}
                        {fmt(totalVendido)} {paquetes} vendidos en{' '}
                        {plural(vendidos.pedidos, 'pedido', 'pedidos')}
                    </p>
                )}
            </Tarjeta>
        </>
    );
}
