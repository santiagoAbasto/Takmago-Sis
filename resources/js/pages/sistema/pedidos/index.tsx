import { Head, Link, router, usePage } from '@inertiajs/react';
import { useState } from 'react';
import { Icono } from '@/components/takmago/icono';
import {
    BadgeEstado,
    Boton,
    BotonIcono,
    Buscador,
    Cifra,
    Confirmar,
    Encabezado,
    Herramientas,
    Inicial,
    Paginacion,
    Pie,
    SelectFiltro,
    Sigla,
    Solapas,
    Tabla,
    Tarjeta,
    Td,
    Th,
    useFiltros,
} from '@/components/takmago/ui';
import type { Cantidad, Opcion, Paginado, Producto, Tab } from '@/lib/takmago';
import {
    fecha,
    fmt,
    hora,
    numeroPedido,
    palletsYCajones,
    plural,
    resumen,
} from '@/lib/takmago';
import type { Sistema } from '@/lib/sistema';
import { cantidad, equivalencias, useSistema } from '@/lib/sistema';
import { cn } from '@/lib/utils';
import pedidos from '@/routes/sistema/pedidos';

type Pedido = {
    id: number;
    fecha: string;
    estado: string;
    chofer_id: number | null;
    cliente: { id: number; nombre: string; tipo: string | null };
    vendedor: { id: number; name: string } | null;
    items: Cantidad[];
    /** Cargado sin stock suficiente: "faltan 20 cajones de B1 en Cyclamen". */
    falta_stock: string | null;
    /** Cancelaciones y eliminación, el más nuevo primero: en «Eliminados» se muestra quién y por qué. */
    historial: { motivo: string; user: { name: string } | null }[];
};

type Props = {
    filtros: {
        deposito?: string;
        q?: string;
        dias: string;
        cliente?: string;
        vendedor?: string;
        camion?: string;
        eliminados?: string;
    };
    tabs: Tab[];
    totalPedidos: number;
    pedidos: Paginado<Pedido>;
    totales: Cantidad[];
    productos: Producto[];
    clientes: { id: number; nombre: string }[];
    vendedores: Opcion[];
    choferes: Opcion[];
    camiones: string[];
    estados: Record<string, string>;
};

/** Íconos de acción de las filas: 18 px, sin fondo, separados 16 px (celda "Acciones" del Figma). */
const ACCION =
    'inline-flex size-auto cursor-pointer items-center justify-center rounded p-0 text-tinta-2 hover:bg-transparent hover:text-tinta';

const DIAS = [
    { valor: 'recientes', label: 'Más reciente' },
    { valor: '7', label: 'Últimos 7 días' },
    { valor: '30', label: 'Últimos 30 días' },
    { valor: '90', label: 'Últimos 90 días' },
    { valor: 'todos', label: 'Todas' },
];

/**
 * Recyclamen muestra cada cantidad en sus equivalentes: paquetes enteros y el total en unidades
 * (12 paquetes · 1.500 unidades), sumando producto por producto.
 */
function equivalentes(s: Sistema, items: Cantidad[], productos: Producto[]) {
    const porId = new Map(productos.map((p) => [p.id, p]));

    return items.reduce(
        (acc, i) => {
            const e = equivalencias(
                s,
                Number(i.cajones),
                porId.get(i.producto_id),
            );

            return {
                bultos: acc.bultos + e.bultos,
                unidades: acc.unidades + e.unidades,
            };
        },
        { bultos: 0, unidades: 0 },
    );
}

function capital(texto: string) {
    return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function SelectChofer({
    pedido,
    choferes,
    editable,
}: {
    pedido: Pedido;
    choferes: Opcion[];
    editable: boolean;
}) {
    return (
        <label className="relative flex h-[34px] w-full items-center rounded-lg border border-linea bg-white pr-8 pl-3 text-[13px] leading-[18px] font-medium text-tinta focus-within:border-verde">
            <span className="truncate">
                {choferes.find((c) => c.id === pedido.chofer_id)?.name ??
                    'Sin asignar'}
            </span>
            <Icono
                nombre="chevron-abajo"
                size={16}
                className="absolute right-2.5 text-tinta-2"
            />
            <select
                aria-label="Chofer"
                disabled={!editable}
                value={pedido.chofer_id ?? ''}
                onChange={(e) =>
                    router.patch(
                        pedidos.chofer.url({ pedido: pedido.id }),
                        { chofer_id: e.target.value || null },
                        { preserveScroll: true, preserveState: true },
                    )
                }
                className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-default"
            >
                <option value="">Sin asignar</option>
                {choferes.map((c) => (
                    <option key={c.id} value={c.id}>
                        {c.name}
                    </option>
                ))}
            </select>
        </label>
    );
}

export default function PedidosIndex(props: Props) {
    const { filtros, productos } = props;
    const { auth } = usePage().props;
    const editable = auth.user.permisos.pedidos === 'editar';
    const filtrar = useFiltros(pedidos.index.url(), filtros);
    const [borrar, setBorrar] = useState<Pedido | null>(null);
    const sistema = useSistema();
    // Avícola separa por depósito y asigna chofer desde la lista; Recyclamen tiene un solo depósito
    // y cuenta en paquetes y unidades, con filtro por camión (así está en cada Figma).
    const varios = sistema.multiDeposito;
    // Con el filtro de camión son cinco controles: a 1366 no entran a 420 + 4 × 240, así que los selects
    // se angostan y el buscador ocupa lo que queda.
    const angosto = varios ? undefined : 'sm:w-[205px]';
    const total = resumen(props.totales, productos);
    const totalEq = equivalentes(sistema, props.totales, productos);
    const url = (deposito?: number) =>
        pedidos.index.url(
            {},
            { query: { ...filtros, deposito, page: undefined } },
        );

    return (
        <>
            <Head title="Pedidos" />
            <Encabezado
                titulo="Pedidos"
                bajada={`${plural(props.totalPedidos, 'pedido', 'pedidos')} ${
                    DIAS.find((d) => d.valor === filtros.dias)
                        ?.label.toLowerCase()
                        .replace('todas', 'en total')
                        .replace(
                            'más reciente',
                            'en total, del más reciente al más antiguo',
                        ) ?? ''
                }${varios ? ', separados por depósito' : ''}`}
                acciones={
                    editable && (
                        <Boton icono="plus" href={pedidos.create.url()}>
                            Nuevo pedido
                        </Boton>
                    )
                }
            />
            {varios && (
                <Solapas
                    items={[
                        {
                            label: 'Todos',
                            total: props.totalPedidos,
                            href: url(),
                            activa: !filtros.deposito,
                        },
                        ...props.tabs.map((t) => ({
                            label: t.nombre,
                            total: t.total,
                            href: url(t.id),
                            activa: String(t.id) === String(filtros.deposito),
                        })),
                    ]}
                />
            )}

            <Tarjeta className="mt-6">
                <Herramientas>
                    <Buscador
                        valor={filtros.q ?? ''}
                        onBuscar={(q) => filtrar({ q })}
                        placeholder="Buscar por número o cliente..."
                        className={
                            angosto
                                ? 'sm:w-auto sm:min-w-[260px] sm:flex-1'
                                : undefined
                        }
                    />
                    <SelectFiltro
                        className={angosto}
                        etiqueta="Fecha"
                        valor={filtros.dias}
                        opciones={DIAS}
                        onChange={(dias) => filtrar({ dias })}
                    />
                    <SelectFiltro
                        className={angosto}
                        etiqueta="Cliente"
                        valor={filtros.cliente ?? ''}
                        opciones={[
                            { valor: '', label: 'Todos' },
                            ...props.clientes.map((c) => ({
                                valor: String(c.id),
                                label: c.nombre,
                            })),
                        ]}
                        onChange={(cliente) => filtrar({ cliente })}
                    />
                    <SelectFiltro
                        className={angosto}
                        etiqueta="Vendedor"
                        valor={filtros.vendedor ?? ''}
                        opciones={[
                            { valor: '', label: 'Todos' },
                            ...props.vendedores.map((v) => ({
                                valor: String(v.id),
                                label: v.name,
                            })),
                        ]}
                        onChange={(vendedor) => filtrar({ vendedor })}
                    />
                    {!varios && (
                        <SelectFiltro
                            className={angosto}
                            etiqueta="Camión"
                            valor={filtros.camion ?? ''}
                            opciones={[
                                { valor: '', label: 'Todos' },
                                ...props.camiones.map((c) => ({
                                    valor: c,
                                    label: c,
                                })),
                            ]}
                            onChange={(camion) => filtrar({ camion })}
                        />
                    )}
                    <SelectFiltro
                        className={angosto}
                        etiqueta="Ver"
                        valor={filtros.eliminados ?? ''}
                        opciones={[
                            { valor: '', label: 'Pedidos' },
                            { valor: '1', label: 'Eliminados' },
                        ]}
                        onChange={(eliminados) => filtrar({ eliminados })}
                    />
                </Herramientas>
                <Tabla>
                    <thead>
                        {varios ? (
                            <tr>
                                {/* Anchos del Figma (140/180/250/200/190/190/150/150/160/68 de 1678) en proporción; a 1366 el contenido largo se corta. */}
                                <Th className="w-[8.34%]">N° pedido</Th>
                                <Th className="w-[10.73%]">Fecha</Th>
                                <Th className="w-[14.9%]">Cliente</Th>
                                <Th className="w-[11.92%]">Vendedor</Th>
                                <Th className="w-[11.32%]">Chofer</Th>
                                <Th className="w-[11.32%]">Productos</Th>
                                <Th className="w-[8.94%] pr-6 text-right">
                                    Pallets
                                </Th>
                                <Th className="w-[8.94%] pr-6 text-right">
                                    Cajones
                                </Th>
                                <Th className="w-[9.54%]">Estado</Th>
                                <Th className="w-[4.05%]" />
                            </tr>
                        ) : (
                            <tr>
                                {/* Recyclamen (140/180/310/250/190/150/150/200/108 de 1678): sin chofer, en paquetes y unidades. */}
                                <Th className="w-[8.34%]">N° pedido</Th>
                                <Th className="w-[10.73%]">Fecha</Th>
                                <Th className="w-[18.47%]">Cliente</Th>
                                <Th className="w-[14.9%]">Vendedor</Th>
                                <Th className="w-[11.32%]">Productos</Th>
                                <Th className="w-[8.94%] pr-6 text-right">
                                    {capital(sistema.unidades.bulto[1])}
                                </Th>
                                <Th className="w-[8.94%] pr-6 text-right">
                                    {capital(sistema.unidades.unidad[1])}
                                </Th>
                                <Th className="w-[11.92%]">Estado</Th>
                                <Th className="w-[6.44%]" />
                            </tr>
                        )}
                    </thead>
                    <tbody>
                        {props.pedidos.data.map((p) => {
                            const r = resumen(p.items, productos);
                            const eq = equivalentes(
                                sistema,
                                p.items,
                                productos,
                            );

                            return (
                                <tr key={p.id}>
                                    <Td className="font-semibold">
                                        {numeroPedido(p.id)}
                                    </Td>
                                    <Td>
                                        <span className="block font-medium">
                                            {fecha(p.fecha)}
                                        </span>
                                        <span className="mt-0.5 block text-[12px] leading-4 text-tinta-2">
                                            {hora(p.fecha)} hs
                                        </span>
                                    </Td>
                                    <Td>
                                        <span className="flex items-center gap-3">
                                            <Sigla
                                                texto={p.cliente.nombre}
                                                className="w-9 text-[12px] leading-4"
                                            />
                                            <span
                                                className={cn(
                                                    'min-w-0',
                                                    varios
                                                        ? 'max-w-[130px]'
                                                        : 'max-w-[220px]',
                                                )}
                                            >
                                                <span className="block truncate font-semibold">
                                                    {p.cliente.nombre}
                                                </span>
                                                <span className="mt-0.5 block truncate text-[12px] leading-4 text-tinta-2">
                                                    {p.cliente.tipo}
                                                </span>
                                            </span>
                                        </span>
                                    </Td>
                                    <Td>
                                        {p.vendedor && (
                                            <span className="flex items-center gap-3 font-medium text-grafito">
                                                <Inicial
                                                    nombre={p.vendedor.name}
                                                />
                                                <span
                                                    className={cn(
                                                        'truncate',
                                                        varios
                                                            ? 'max-w-[100px]'
                                                            : 'max-w-[160px]',
                                                    )}
                                                >
                                                    {p.vendedor.name}
                                                </span>
                                            </span>
                                        )}
                                    </Td>
                                    {varios && (
                                        <Td className="pr-4">
                                            <SelectChofer
                                                pedido={p}
                                                choferes={props.choferes}
                                                editable={editable}
                                            />
                                        </Td>
                                    )}
                                    <Td className="whitespace-nowrap text-grafito">
                                        {plural(
                                            p.items.length,
                                            'producto',
                                            'productos',
                                        )}
                                    </Td>
                                    <Td className="pr-6 text-right">
                                        <Cifra
                                            valor={
                                                varios ? r.pallets : eq.bultos
                                            }
                                        />
                                    </Td>
                                    <Td className="pr-6 text-right">
                                        <Cifra
                                            valor={
                                                varios ? r.cajones : eq.unidades
                                            }
                                        />
                                    </Td>
                                    <Td>
                                        {filtros.eliminados ? (
                                            <>
                                                <BadgeEstado
                                                    estado="cancelado"
                                                    label="Eliminado"
                                                />
                                                <span className="mt-1 block text-[12px] leading-4 text-tinta-2">
                                                    {p.historial[0]?.user
                                                        ?.name ?? '—'}
                                                    : {p.historial[0]?.motivo}
                                                </span>
                                            </>
                                        ) : (
                                            <span className="inline-flex flex-col items-start gap-1">
                                                <BadgeEstado
                                                    estado={p.estado}
                                                    label={
                                                        props.estados[p.estado]
                                                    }
                                                />
                                                {p.falta_stock && (
                                                    <span
                                                        title={`No alcanza el stock: ${p.falta_stock}`}
                                                        className="inline-flex h-5 items-center rounded-full bg-red-50 px-2 text-[11px] leading-4 font-semibold whitespace-nowrap text-red-700"
                                                    >
                                                        Falta stock
                                                    </span>
                                                )}
                                            </span>
                                        )}
                                    </Td>
                                    <Td className="pr-5 pl-0 text-right whitespace-nowrap">
                                        <span className="inline-flex items-center gap-4">
                                            {/* Lo eliminado ya no se abre ni se edita. */}
                                            {filtros.eliminados ? null : editable ? (
                                                <>
                                                    <Link
                                                        href={pedidos.edit.url({
                                                            pedido: p.id,
                                                        })}
                                                        aria-label="Editar pedido"
                                                        title="Editar"
                                                        className={ACCION}
                                                    >
                                                        <Icono
                                                            nombre="editar"
                                                            size={18}
                                                        />
                                                    </Link>
                                                    <BotonIcono
                                                        icono="papelera"
                                                        label="Eliminar pedido"
                                                        onClick={() =>
                                                            setBorrar(p)
                                                        }
                                                        className={ACCION}
                                                    />
                                                </>
                                            ) : (
                                                <Link
                                                    href={pedidos.edit.url({
                                                        pedido: p.id,
                                                    })}
                                                    aria-label="Ver pedido"
                                                    title="Ver"
                                                    className={ACCION}
                                                >
                                                    <Icono
                                                        nombre="ojo"
                                                        size={18}
                                                    />
                                                </Link>
                                            )}
                                        </span>
                                    </Td>
                                </tr>
                            );
                        })}
                        {!props.pedidos.data.length && (
                            <tr>
                                <Td
                                    colSpan={varios ? 10 : 9}
                                    className="text-center text-[13px] text-tinta-2"
                                >
                                    No hay pedidos con estos filtros.
                                </Td>
                            </tr>
                        )}
                    </tbody>
                </Tabla>
                <Pie
                    izquierda={
                        <>
                            Mostrando {fmt(props.pedidos.data.length)} de{' '}
                            {plural(props.pedidos.total, 'pedido', 'pedidos')}
                            <Paginacion pagina={props.pedidos} />
                        </>
                    }
                    derecha={`Total pedido: ${
                        varios
                            ? palletsYCajones(total)
                            : `${cantidad(sistema, 'bulto', totalEq.bultos)} y ${cantidad(sistema, 'unidad', totalEq.unidades)}`
                    }`}
                />
            </Tarjeta>

            {borrar && (
                <Confirmar
                    abierto
                    onCerrar={() => setBorrar(null)}
                    titulo={`Eliminar el pedido ${numeroPedido(borrar.id)}`}
                    texto={`El pedido de ${borrar.cliente.nombre} pasa a «Eliminados» con el motivo y quién lo borró. Si ya había descontado stock, el stock vuelve al depósito.`}
                    accion={pedidos.destroy({ pedido: borrar.id })}
                    motivo="Motivo de la eliminación"
                />
            )}
        </>
    );
}
