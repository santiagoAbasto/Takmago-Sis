import { Head, Link, router, usePage } from '@inertiajs/react';
import { useState } from 'react';
import { Icono } from '@/components/takmago/icono';
import {
    Boton,
    Buscador,
    Cifra,
    Encabezado,
    FechaFiltro,
    Herramientas,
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
import type { Cantidad, Cliente, Deposito, Producto, Tab } from '@/lib/avicola';
import {
    fmt,
    horario,
    numeroPedido,
    palletsYCajones,
    plural,
    resumen,
} from '@/lib/avicola';
import { cn } from '@/lib/utils';
import hojaRuta from '@/routes/avicola/hoja-ruta';

type Pedido = {
    id: number;
    estado: string;
    cliente: Cliente;
    items: (Cantidad & { deposito_id?: number })[];
    hoja_ruta: { id: number } | null;
};

type Props = {
    filtros: {
        fecha: string;
        deposito?: string;
        chofer?: string;
        q?: string;
        localidad?: string;
        camion?: string;
    };
    tabsDeposito: Tab[];
    totalDia: number;
    tabsChofer: Tab[];
    totalDeposito: number;
    pedidos: Pedido[];
    productos: Producto[];
    depositos: Deposito[];
    localidades: string[];
    camiones: string[];
    estados: Record<string, string>;
    transiciones: Record<string, string[]>;
};

const COLOR: Record<string, string> = {
    para_despachar: 'text-[#b8751a] bg-[#b8751a]',
    en_camino: 'text-blue-700 bg-blue-700',
    entregado: 'text-verde bg-verde',
};

/** Casilla de 18 px del Figma (borde 1,5 gris; marcada, verde con tilde). */
function Casilla({
    marcada,
    onChange,
    label,
}: {
    marcada: boolean;
    onChange: () => void;
    label: string;
}) {
    return (
        <button
            type="button"
            role="checkbox"
            aria-checked={marcada}
            aria-label={label}
            onClick={onChange}
            className={cn(
                'inline-flex size-[18px] cursor-pointer items-center justify-center rounded-[4px] text-white',
                marcada ? 'bg-verde' : 'border-[1.5px] border-borde bg-white',
            )}
        >
            {marcada && <Icono nombre="check" size={12} />}
        </button>
    );
}

function SelectEstado({
    pedido,
    estados,
    permitidos,
}: {
    pedido: Pedido;
    estados: Record<string, string>;
    permitidos: string[];
}) {
    const [texto, punto] = (
        COLOR[pedido.estado] ?? 'text-tinta-2 bg-tinta-2'
    ).split(' ');

    return (
        <label
            className={cn(
                'relative inline-flex h-[34px] items-center gap-2 rounded-lg border border-linea bg-white pr-2.5 pl-3 text-[13px] leading-[18px] font-medium whitespace-nowrap focus-within:border-verde',
                texto,
            )}
        >
            <span className={cn('size-2 rounded-full', punto)} />
            {estados[pedido.estado] ?? pedido.estado}
            <Icono nombre="chevron-abajo" size={14} className="text-tinta-2" />
            <select
                aria-label={`Estado del pedido ${numeroPedido(pedido.id)}`}
                value={pedido.estado}
                onChange={(e) =>
                    router.patch(
                        hojaRuta.estado.url(pedido.id),
                        { estado: e.target.value },
                        { preserveScroll: true, preserveState: true },
                    )
                }
                className="absolute inset-0 cursor-pointer opacity-0"
            >
                {Object.entries(estados)
                    .filter(([v]) => permitidos.includes(v))
                    .map(([v, l]) => (
                        <option key={v} value={v}>
                            {l}
                        </option>
                    ))}
            </select>
        </label>
    );
}

export default function HojaRutaIndex(props: Props) {
    const { filtros, productos, pedidos } = props;
    const { auth } = usePage().props;
    const editable = auth.user.permisos.hoja_ruta === 'editar';
    const filtrar = useFiltros(hojaRuta.index.url(), filtros);
    const [elegidos, setElegidos] = useState<number[]>([]);
    const [generando, setGenerando] = useState(false);
    const disponibles = pedidos.filter(
        (p) => p.estado === 'para_despachar' && !p.hoja_ruta,
    );
    const seleccion = pedidos.filter((p) => elegidos.includes(p.id));
    const carga = resumen(
        seleccion.flatMap((p) => p.items),
        productos,
    );
    const url = (cambios: Record<string, unknown>) =>
        hojaRuta.index.url({ query: { ...filtros, ...cambios } });
    const alternar = (id: number) =>
        setElegidos((e) =>
            e.includes(id) ? e.filter((x) => x !== id) : [...e, id],
        );

    const generar = () => {
        // La hoja sale del depósito de la solapa; con "Todos", del depósito que más carga aporta.
        const porDeposito = new Map<number, number>();
        seleccion
            .flatMap((p) => p.items)
            .forEach(
                (i) =>
                    i.deposito_id &&
                    porDeposito.set(
                        i.deposito_id,
                        (porDeposito.get(i.deposito_id) ?? 0) +
                            Number(i.cajones),
                    ),
            );
        const deposito =
            filtros.deposito ??
            [...porDeposito].sort((a, b) => b[1] - a[1])[0]?.[0] ??
            props.depositos[0]?.id;
        router.post(
            hojaRuta.store.url(),
            { pedidos: elegidos, deposito_id: deposito, fecha: filtros.fecha },
            {
                onStart: () => setGenerando(true),
                onFinish: () => setGenerando(false),
            },
        );
    };

    return (
        <>
            <Head title="Hoja de ruta" />
            <Encabezado
                titulo="Hoja de ruta"
                bajada={
                    auth.user.es_chofer
                        ? 'Tus entregas del día, con la dirección de cada cliente.'
                        : 'Pedidos listos para entregar. Seleccioná los que van en el próximo viaje.'
                }
                acciones={
                    editable &&
                    !auth.user.es_chofer && (
                        <Boton
                            icono="ruta"
                            onClick={generar}
                            disabled={!elegidos.length || generando}
                        >
                            Generar hoja de ruta
                            {elegidos.length ? ` (${elegidos.length})` : ''}
                        </Boton>
                    )
                }
            />
            <Solapas
                items={[
                    {
                        label: 'Todos',
                        total: props.totalDia,
                        href: url({ deposito: undefined, chofer: undefined }),
                        activa: !filtros.deposito,
                    },
                    ...props.tabsDeposito.map((t) => ({
                        label: t.nombre,
                        total: t.total,
                        href: url({ deposito: t.id, chofer: undefined }),
                        activa: String(t.id) === String(filtros.deposito),
                    })),
                ]}
            />
            {!auth.user.es_chofer && props.tabsChofer.length > 0 && (
                <Solapas
                    className="mt-6"
                    items={[
                        {
                            label: 'Todos',
                            total: props.totalDeposito,
                            href: url({ chofer: undefined }),
                            activa: !filtros.chofer,
                        },
                        ...props.tabsChofer.map((t) => ({
                            label: t.nombre,
                            total: t.total,
                            href: url({ chofer: t.id }),
                            activa: String(t.id) === String(filtros.chofer),
                        })),
                    ]}
                />
            )}

            <Tarjeta className="mt-6">
                <Herramientas>
                    <Buscador
                        valor={filtros.q ?? ''}
                        onBuscar={(q) => filtrar({ q })}
                        placeholder="Buscar por número, cliente o dirección..."
                    />
                    <FechaFiltro
                        etiqueta="Entrega"
                        icono="chevron-abajo"
                        valor={filtros.fecha}
                        onChange={(fecha) => filtrar({ fecha })}
                        className="w-[240px]"
                    />
                    <SelectFiltro
                        etiqueta="Localidad"
                        valor={filtros.localidad ?? ''}
                        opciones={[
                            { valor: '', label: 'Todas' },
                            ...props.localidades.map((l) => ({
                                valor: l,
                                label: l,
                            })),
                        ]}
                        onChange={(localidad) => filtrar({ localidad })}
                    />
                    <SelectFiltro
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
                </Herramientas>
                {seleccion.length > 0 && (
                    <div className="flex h-10 items-center gap-3 bg-verde-50 px-4 text-[13px] leading-[normal]">
                        <span className="font-semibold text-verde-texto">
                            {plural(
                                seleccion.length,
                                'pedido seleccionado',
                                'pedidos seleccionados',
                            )}
                        </span>
                        <span className="text-tinta-2">
                            {plural(carga.pallets, 'pallet', 'pallets')} ·{' '}
                            {plural(carga.cajones, 'cajón', 'cajones')}
                        </span>
                        <button
                            type="button"
                            onClick={() => setElegidos([])}
                            className="ml-auto cursor-pointer font-semibold text-verde underline"
                        >
                            Limpiar selección
                        </button>
                    </div>
                )}
                <Tabla>
                    <thead>
                        <tr>
                            {/* Anchos del Figma (56/100/300/360/200/160/160 de 1678) en proporción. */}
                            <Th className="w-[3.34%] pr-0">
                                {editable &&
                                    !auth.user.es_chofer &&
                                    disponibles.length > 0 && (
                                        <Casilla
                                            marcada={disponibles.every((p) =>
                                                elegidos.includes(p.id),
                                            )}
                                            onChange={() =>
                                                setElegidos(
                                                    disponibles.every((p) =>
                                                        elegidos.includes(p.id),
                                                    )
                                                        ? []
                                                        : disponibles.map(
                                                              (p) => p.id,
                                                          ),
                                                )
                                            }
                                            label="Seleccionar todos"
                                        />
                                    )}
                            </Th>
                            <Th className="w-[5.96%]">N° pedido</Th>
                            <Th className="w-[17.88%]">Cliente</Th>
                            <Th className="w-[21.45%]">Dirección de entrega</Th>
                            <Th className="w-[11.92%]">Horario de atención</Th>
                            <Th className="w-[9.54%]">Pallets</Th>
                            <Th className="w-[9.54%]">Cajones</Th>
                            <Th>Estado</Th>
                        </tr>
                    </thead>
                    <tbody>
                        {pedidos.map((p) => {
                            const r = resumen(p.items, productos);
                            const marcado = elegidos.includes(p.id);
                            const libre = disponibles.includes(p);

                            return (
                                <tr
                                    key={p.id}
                                    className={cn(marcado && 'bg-verde-50')}
                                >
                                    <Td className="pr-0">
                                        {editable &&
                                            !auth.user.es_chofer &&
                                            libre && (
                                                <Casilla
                                                    marcada={marcado}
                                                    onChange={() =>
                                                        alternar(p.id)
                                                    }
                                                    label={`Seleccionar ${numeroPedido(p.id)}`}
                                                />
                                            )}
                                    </Td>
                                    <Td>
                                        <span className="block font-semibold">
                                            {numeroPedido(p.id)}
                                        </span>
                                        {p.hoja_ruta && (
                                            <Link
                                                href={hojaRuta.show.url(
                                                    p.hoja_ruta.id,
                                                )}
                                                className="mt-0.5 block text-[12px] leading-4 font-medium text-verde hover:underline"
                                            >
                                                Hoja #{p.hoja_ruta.id}
                                            </Link>
                                        )}
                                    </Td>
                                    <Td>
                                        <span className="flex items-center gap-3">
                                            <Sigla
                                                texto={p.cliente.nombre}
                                                className="w-9 text-[12px] leading-4"
                                            />
                                            <span className="max-w-[160px] min-w-0">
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
                                        <span className="block font-medium">
                                            {p.cliente.direccion ?? '—'}
                                        </span>
                                        <span className="mt-0.5 block text-[12px] leading-4 text-tinta-2">
                                            {[
                                                p.cliente.localidad,
                                                p.cliente.provincia,
                                            ]
                                                .filter(Boolean)
                                                .join(', ')}
                                        </span>
                                    </Td>
                                    <Td className="font-medium whitespace-nowrap text-grafito">
                                        {horario(
                                            p.cliente.horario_desde,
                                            p.cliente.horario_hasta,
                                        )}
                                    </Td>
                                    <Td>
                                        <Cifra
                                            valor={r.pallets}
                                            unidad={
                                                r.pallets === 1
                                                    ? 'pallet'
                                                    : 'pallets'
                                            }
                                            guion="text-tinta"
                                        />
                                    </Td>
                                    <Td>
                                        <Cifra
                                            valor={r.cajones}
                                            unidad={
                                                r.cajones === 1
                                                    ? 'cajón'
                                                    : 'cajones'
                                            }
                                            guion="text-tinta"
                                        />
                                    </Td>
                                    <Td>
                                        {editable ? (
                                            <SelectEstado
                                                pedido={p}
                                                estados={props.estados}
                                                permitidos={
                                                    props.transiciones[
                                                        p.estado
                                                    ] ?? []
                                                }
                                            />
                                        ) : (
                                            props.estados[p.estado]
                                        )}
                                    </Td>
                                </tr>
                            );
                        })}
                        {!pedidos.length && (
                            <tr>
                                <Td
                                    colSpan={8}
                                    className="text-center text-[13px] text-tinta-2"
                                >
                                    No hay pedidos para entregar este día. Los
                                    pedidos aparecen acá cuando están «Listos
                                    para entregar».
                                </Td>
                            </tr>
                        )}
                    </tbody>
                </Tabla>
                <Pie
                    izquierda={`Mostrando ${fmt(pedidos.length)} de ${plural(props.totalDia, 'pedido listo', 'pedidos listos')} para entregar`}
                    derecha={
                        seleccion.length
                            ? `Carga seleccionada: ${palletsYCajones(carga)}`
                            : undefined
                    }
                />
            </Tarjeta>
        </>
    );
}
