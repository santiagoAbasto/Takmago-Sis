import { Head, useForm, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { Icono } from '@/components/takmago/icono';
import type { NombreIcono } from '@/components/takmago/icono';
import {
    Badge,
    Boton,
    BotonIcono,
    Chip,
    Confirmar,
    Encabezado,
    FECHA_NATIVA,
    Tabla,
    Tarjeta,
    TarjetaTitulo,
    Td,
    Th,
} from '@/components/takmago/ui';
import type { Cliente, Deposito, Opcion, Producto } from '@/lib/avicola';
import {
    COLOR_ESTADO,
    fecha,
    fechaHoraLocal,
    fmt,
    hora,
    horario,
    hoyISO,
    numeroPedido,
    palletsYCajones,
    plural,
    resumen,
    sumarDias,
} from '@/lib/avicola';
import { cn } from '@/lib/utils';
import pedidos from '@/routes/avicola/pedidos';

type Item = {
    producto_id: number;
    deposito_id: number;
    cajones: number;
    vencimiento: string | null;
};

type Pedido = {
    id: number;
    fecha: string;
    fecha_entrega: string;
    estado: string;
    cliente_id: number;
    vendedor_id: number;
    chofer_id: number | null;
    camion: string | null;
    lugar_entrega: string | null;
    observaciones: string | null;
    items: Item[];
    creador: { name: string } | null;
};

type Props = {
    pedido: Pedido | null;
    productos: Producto[];
    depositos: Deposito[];
    clientes: Cliente[];
    vendedores: Opcion[];
    choferes: Opcion[];
    camiones: string[];
    estados: Record<string, string>;
    /** Estados a los que puede pasar el pedido guardado (incluido el actual). */
    transiciones: Record<string, string[]>;
    disponibles: Record<string, number>;
};

const CAMPO =
    'h-12 w-full rounded-lg border border-linea bg-white pl-10 pr-9 text-[15px] text-tinta outline-none focus:border-verde disabled:bg-cabecera';
const CELDA =
    'h-9 w-[60px] rounded-lg border border-linea bg-white px-2 text-right text-[13px] font-semibold text-tinta outline-none focus:border-verde disabled:bg-cabecera';

function Dato({
    label,
    error,
    children,
    className,
}: {
    label: string;
    error?: string;
    children: ReactNode;
    className?: string;
}) {
    return (
        <label className={cn('block', className)}>
            <span className="mb-2 block text-[14px] font-medium text-tinta">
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

/** Campo de 48 px del Figma: ícono a la izquierda, chevron a la derecha si es una lista. */
function ConIcono({
    icono,
    lista,
    children,
}: {
    icono: NombreIcono;
    lista?: boolean;
    children: ReactNode;
}) {
    return (
        <span className="relative block">
            <Icono
                nombre={icono}
                size={18}
                className="pointer-events-none absolute top-1/2 left-3.5 z-10 -translate-y-1/2 text-tinta-2"
            />
            {children}
            {lista && (
                <Icono
                    nombre="chevron-abajo"
                    size={18}
                    className="pointer-events-none absolute top-1/2 right-3.5 z-10 -translate-y-1/2 text-tinta-2"
                />
            )}
        </span>
    );
}

export default function PedidoForm(props: Props) {
    const { pedido, productos, depositos } = props;
    const { auth } = usePage().props;
    const editable = auth.user.permisos.pedidos === 'editar';
    // Lo que ya salió del depósito no cambia de productos ni se borra: solo avanza de estado.
    const salio = ['en_camino', 'entregado'].includes(pedido?.estado ?? '');
    const fijos = !editable || salio;
    const estadosPosibles = Object.entries(props.estados).filter(
        ([v]) => !pedido || props.transiciones[pedido.estado]?.includes(v),
    );
    const porId = new Map(productos.map((p) => [p.id, p]));
    const depositoInicial =
        auth.user.deposito_id ??
        depositos.find((d) => d.tipo === 'productivo')?.id ??
        depositos[0]?.id;
    const [borrar, setBorrar] = useState(false);

    const form = useForm({
        cliente_id: pedido?.cliente_id ?? '',
        vendedor_id:
            pedido?.vendedor_id ??
            props.vendedores.find((v) => v.id === auth.user.id)?.id ??
            '',
        chofer_id: pedido?.chofer_id ?? '',
        camion: pedido?.camion ?? '',
        estado: pedido?.estado ?? 'pendiente',
        fecha: fechaHoraLocal(pedido?.fecha),
        fecha_entrega: pedido?.fecha_entrega ?? sumarDias(hoyISO(), 1),
        lugar_entrega: pedido?.lugar_entrega ?? '',
        observaciones: pedido?.observaciones ?? '',
        items: (pedido?.items ?? []).map(
            ({ producto_id, deposito_id, cajones, vencimiento }) => ({
                producto_id,
                deposito_id,
                cajones,
                vencimiento,
            }),
        ) as Item[],
    });
    const { data, setData, errors } = form;
    const cliente = props.clientes.find(
        (c) => c.id === Number(data.cliente_id),
    );
    const total = resumen(data.items, productos);

    const cambiarItem = (i: number, cambios: Partial<Item>) =>
        setData(
            'items',
            data.items.map((it, j) => (j === i ? { ...it, ...cambios } : it)),
        );
    const agregar = () => {
        const usado = new Set(data.items.map((i) => i.producto_id));
        const libre = productos.find((p) => !usado.has(p.id)) ?? productos[0];
        setData('items', [
            ...data.items,
            {
                producto_id: libre.id,
                deposito_id: depositoInicial,
                cajones: libre.cajones_por_pallet ?? 1,
                vencimiento: null,
            },
        ]);
    };
    const guardar = () =>
        pedido
            ? form.put(pedidos.update.url(pedido.id), { preserveScroll: true })
            : form.post(pedidos.store.url());
    const errorItems =
        errors.items ??
        Object.entries(errors).find(([k]) => k.startsWith('items.'))?.[1];

    return (
        <>
            <Head
                title={
                    pedido
                        ? `Pedido ${numeroPedido(pedido.id)}`
                        : 'Nuevo pedido'
                }
            />
            <Encabezado
                migas={[
                    { label: 'Pedidos', href: pedidos.index.url() },
                    {
                        label: pedido
                            ? `Pedido ${numeroPedido(pedido.id)}`
                            : 'Nuevo pedido',
                    },
                ]}
                volver={pedidos.index.url()}
                titulo={
                    pedido
                        ? `Pedido ${numeroPedido(pedido.id)}`
                        : 'Nuevo pedido'
                }
                bajada={
                    pedido
                        ? `Cargado por ${pedido.creador?.name ?? 'el sistema'} el ${fecha(pedido.fecha)} a las ${hora(pedido.fecha)} hs`
                        : 'Elegí el cliente, los productos y de qué depósito sale cada uno'
                }
                acciones={
                    editable && (
                        <>
                            {pedido && !salio && (
                                <Boton
                                    variante="peligro"
                                    icono="papelera"
                                    onClick={() => setBorrar(true)}
                                >
                                    Eliminar pedido
                                </Boton>
                            )}
                            <Boton
                                icono="check"
                                onClick={guardar}
                                disabled={form.processing}
                            >
                                {pedido ? 'Guardar cambios' : 'Crear pedido'}
                            </Boton>
                        </>
                    )
                }
            />

            <div className="mt-6 grid grid-cols-[minmax(0,1fr)_400px] items-start gap-6">
                <Tarjeta>
                    <TarjetaTitulo
                        titulo="Productos del pedido"
                        bajada={
                            salio
                                ? `${plural(data.items.length, 'producto', 'productos')} · ya salió del depósito: los productos no se cambian`
                                : `${plural(data.items.length, 'producto', 'productos')} · los cajones completan pallets y maples`
                        }
                        acciones={
                            !fijos && (
                                <Boton
                                    variante="secundario"
                                    icono="plus"
                                    onClick={agregar}
                                >
                                    Agregar producto
                                </Boton>
                            )
                        }
                    />
                    <Tabla>
                        <thead>
                            <tr>
                                <Th>Producto</Th>
                                <Th className="text-right">Pallets</Th>
                                <Th className="text-right">Cajones</Th>
                                <Th className="text-right">Maples</Th>
                                <Th>Vencimiento</Th>
                                <Th>Depósito</Th>
                                <Th />
                            </tr>
                        </thead>
                        <tbody>
                            {data.items.map((it, i) => {
                                const p = porId.get(Number(it.producto_id));
                                const porPallet = p?.cajones_por_pallet ?? null;
                                const disponible =
                                    props.disponibles[
                                        `${it.producto_id}-${it.deposito_id}`
                                    ] ?? 0;
                                const falta = Number(it.cajones) > disponible;

                                return (
                                    <tr key={i}>
                                        <Td className="pr-2">
                                            <label className="relative flex items-center gap-2.5">
                                                {p && (
                                                    <Chip
                                                        codigo={p.codigo}
                                                        categoria={p.categoria}
                                                    />
                                                )}
                                                <span className="max-w-[150px] min-w-0">
                                                    <span className="block truncate text-[13px] leading-4 font-medium">
                                                        {p?.nombre}
                                                    </span>
                                                    <span className="block truncate text-[11px] leading-4 text-tinta-2">
                                                        {p?.descripcion}
                                                    </span>
                                                </span>
                                                <select
                                                    aria-label="Producto"
                                                    disabled={fijos}
                                                    value={it.producto_id}
                                                    onChange={(e) =>
                                                        cambiarItem(i, {
                                                            producto_id: Number(
                                                                e.target.value,
                                                            ),
                                                        })
                                                    }
                                                    className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-default"
                                                >
                                                    {productos.map((o) => (
                                                        <option
                                                            key={o.id}
                                                            value={o.id}
                                                        >
                                                            {o.codigo} ·{' '}
                                                            {o.nombre}
                                                        </option>
                                                    ))}
                                                </select>
                                            </label>
                                        </Td>
                                        <Td className="px-1.5 text-right">
                                            <input
                                                aria-label="Pallets"
                                                type="number"
                                                min={0}
                                                step={0.5}
                                                disabled={fijos || !porPallet}
                                                value={
                                                    porPallet
                                                        ? Math.round(
                                                              (Number(
                                                                  it.cajones,
                                                              ) /
                                                                  porPallet) *
                                                                  100,
                                                          ) / 100
                                                        : ''
                                                }
                                                onChange={(e) =>
                                                    porPallet &&
                                                    cambiarItem(i, {
                                                        cajones: Math.round(
                                                            Number(
                                                                e.target.value,
                                                            ) * porPallet,
                                                        ),
                                                    })
                                                }
                                                className={CELDA}
                                            />
                                        </Td>
                                        <Td className="px-1.5 text-right">
                                            <input
                                                aria-label="Cajones"
                                                type="number"
                                                min={1}
                                                disabled={fijos}
                                                value={it.cajones}
                                                onChange={(e) =>
                                                    cambiarItem(i, {
                                                        cajones: Math.max(
                                                            0,
                                                            Math.trunc(
                                                                Number(
                                                                    e.target
                                                                        .value,
                                                                ),
                                                            ),
                                                        ),
                                                    })
                                                }
                                                className={CELDA}
                                            />
                                        </Td>
                                        <Td className="px-1.5 text-right">
                                            <span
                                                className={cn(
                                                    CELDA,
                                                    'inline-flex w-[68px] items-center justify-end bg-cabecera',
                                                )}
                                            >
                                                {fmt(
                                                    Number(it.cajones) *
                                                        (p?.maples_por_cajon ??
                                                            0),
                                                )}
                                            </span>
                                        </Td>
                                        <Td className="px-1.5">
                                            <label className="relative inline-flex h-7 items-center gap-1 rounded-md border border-linea bg-white px-2 text-[11px] font-medium whitespace-nowrap text-amber-700 focus-within:border-verde">
                                                {it.vencimiento
                                                    ? `Vence ${fecha(it.vencimiento)}`
                                                    : 'Sin vencimiento'}
                                                <Icono
                                                    nombre="chevron-abajo"
                                                    size={14}
                                                />
                                                <input
                                                    aria-label="Vencimiento"
                                                    type="date"
                                                    disabled={fijos}
                                                    value={it.vencimiento ?? ''}
                                                    onChange={(e) =>
                                                        cambiarItem(i, {
                                                            vencimiento:
                                                                e.target
                                                                    .value ||
                                                                null,
                                                        })
                                                    }
                                                    className={cn(
                                                        'absolute inset-0 cursor-pointer opacity-0 disabled:cursor-default',
                                                        FECHA_NATIVA,
                                                    )}
                                                />
                                            </label>
                                        </Td>
                                        <Td className="px-1.5 pt-2">
                                            <label className="relative flex h-8 w-[130px] items-center rounded-lg border border-linea bg-white pr-7 pl-2.5 text-[12px] focus-within:border-verde">
                                                <span className="truncate">
                                                    {
                                                        depositos.find(
                                                            (d) =>
                                                                d.id ===
                                                                Number(
                                                                    it.deposito_id,
                                                                ),
                                                        )?.nombre
                                                    }
                                                </span>
                                                <Icono
                                                    nombre="chevron-abajo"
                                                    size={14}
                                                    className="absolute right-2 text-tinta-2"
                                                />
                                                <select
                                                    aria-label="Depósito"
                                                    disabled={fijos}
                                                    value={it.deposito_id}
                                                    onChange={(e) =>
                                                        cambiarItem(i, {
                                                            deposito_id: Number(
                                                                e.target.value,
                                                            ),
                                                        })
                                                    }
                                                    className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-default"
                                                >
                                                    {depositos.map((d) => (
                                                        <option
                                                            key={d.id}
                                                            value={d.id}
                                                        >
                                                            {d.nombre}
                                                        </option>
                                                    ))}
                                                </select>
                                            </label>
                                            <span
                                                className={cn(
                                                    'mt-0.5 block text-[10px]',
                                                    falta
                                                        ? 'font-semibold text-red-700'
                                                        : 'text-tinta-2',
                                                )}
                                            >
                                                {fmt(Math.max(0, disponible))}{' '}
                                                disponibles
                                            </span>
                                        </Td>
                                        <Td className="pr-3 pl-1 text-right">
                                            {!fijos && (
                                                <BotonIcono
                                                    icono="papelera"
                                                    label="Quitar producto"
                                                    onClick={() =>
                                                        setData(
                                                            'items',
                                                            data.items.filter(
                                                                (_, j) =>
                                                                    j !== i,
                                                            ),
                                                        )
                                                    }
                                                />
                                            )}
                                        </Td>
                                    </tr>
                                );
                            })}
                            {!data.items.length && (
                                <tr>
                                    <Td
                                        colSpan={7}
                                        className="text-center text-[13px] text-tinta-2"
                                    >
                                        Todavía no hay productos. Tocá «Agregar
                                        producto».
                                    </Td>
                                </tr>
                            )}
                        </tbody>
                    </Tabla>
                    {errorItems && (
                        <p className="border-t border-linea px-6 py-3 text-[13px] text-red-700">
                            {errorItems}
                        </p>
                    )}
                    <div className="flex h-[52px] items-center justify-between border-t border-linea bg-cabecera px-6 text-[14px]">
                        <span className="font-semibold text-tinta">
                            Total del pedido
                        </span>
                        <span className="font-bold text-tinta">
                            {palletsYCajones(total)}
                        </span>
                    </div>
                </Tarjeta>

                <div className="space-y-6">
                    <Tarjeta className="p-6">
                        <h2 className="text-[18px] leading-6 font-semibold text-tinta">
                            Datos generales
                        </h2>
                        <p className="mt-1 text-[13px] text-tinta-2">
                            Podés editar cualquiera de estos datos.
                        </p>
                        <fieldset
                            disabled={!editable}
                            className="mt-4 space-y-4"
                        >
                            <Dato
                                label="Estado del pedido"
                                error={errors.estado}
                            >
                                <span className="relative flex h-12 items-center rounded-lg border border-linea bg-white px-3.5 focus-within:border-verde">
                                    <Badge
                                        className={COLOR_ESTADO[data.estado]}
                                    >
                                        {props.estados[data.estado]}
                                    </Badge>
                                    <Icono
                                        nombre="chevron-abajo"
                                        size={18}
                                        className="ml-auto text-tinta-2"
                                    />
                                    <select
                                        aria-label="Estado del pedido"
                                        value={data.estado}
                                        onChange={(e) =>
                                            setData('estado', e.target.value)
                                        }
                                        className="absolute inset-0 cursor-pointer opacity-0"
                                    >
                                        {estadosPosibles.map(([v, l]) => (
                                            <option key={v} value={v}>
                                                {l}
                                            </option>
                                        ))}
                                    </select>
                                </span>
                            </Dato>
                            <Dato label="Cliente" error={errors.cliente_id}>
                                <ConIcono icono="clientes" lista>
                                    <select
                                        value={data.cliente_id}
                                        onChange={(e) => {
                                            const c = props.clientes.find(
                                                (x) =>
                                                    x.id ===
                                                    Number(e.target.value),
                                            );
                                            form.setData((d) => ({
                                                ...d,
                                                cliente_id: Number(
                                                    e.target.value,
                                                ),
                                                lugar_entrega:
                                                    d.lugar_entrega ||
                                                    (c?.localidad ?? ''),
                                            }));
                                        }}
                                        className={cn(CAMPO, 'appearance-none')}
                                    >
                                        <option value="">
                                            Elegí un cliente
                                        </option>
                                        {props.clientes.map((c) => (
                                            <option key={c.id} value={c.id}>
                                                {c.nombre}
                                            </option>
                                        ))}
                                    </select>
                                </ConIcono>
                            </Dato>
                            <Dato
                                label="Lugar de entrega"
                                error={errors.lugar_entrega}
                            >
                                <ConIcono icono="ubicacion" lista>
                                    <input
                                        list="lugares"
                                        value={data.lugar_entrega}
                                        onChange={(e) =>
                                            setData(
                                                'lugar_entrega',
                                                e.target.value,
                                            )
                                        }
                                        placeholder="Dónde se entrega"
                                        className={CAMPO}
                                    />
                                    <datalist id="lugares">
                                        {[
                                            cliente?.localidad,
                                            cliente?.direccion,
                                            ...depositos.map(
                                                (d) => `Retira en ${d.nombre}`,
                                            ),
                                        ]
                                            .filter(Boolean)
                                            .map((l) => (
                                                <option key={l} value={l!} />
                                            ))}
                                    </datalist>
                                </ConIcono>
                            </Dato>
                            <Dato label="Vendedor" error={errors.vendedor_id}>
                                <ConIcono icono="usuario" lista>
                                    <select
                                        value={data.vendedor_id}
                                        onChange={(e) =>
                                            setData(
                                                'vendedor_id',
                                                Number(e.target.value),
                                            )
                                        }
                                        className={cn(CAMPO, 'appearance-none')}
                                    >
                                        <option value="">
                                            Elegí el vendedor
                                        </option>
                                        {props.vendedores.map((v) => (
                                            <option key={v.id} value={v.id}>
                                                {v.name}
                                            </option>
                                        ))}
                                    </select>
                                </ConIcono>
                            </Dato>
                            <Dato label="Fecha del pedido" error={errors.fecha}>
                                <ConIcono icono="calendario">
                                    <input
                                        type="date"
                                        value={data.fecha.slice(0, 10)}
                                        onChange={(e) =>
                                            e.target.value &&
                                            setData(
                                                'fecha',
                                                `${e.target.value} ${data.fecha.slice(11, 16)}`,
                                            )
                                        }
                                        className={cn(
                                            CAMPO,
                                            'relative',
                                            FECHA_NATIVA,
                                        )}
                                    />
                                </ConIcono>
                            </Dato>
                            <Dato
                                label="Fecha de entrega"
                                error={errors.fecha_entrega}
                            >
                                <ConIcono icono="calendario">
                                    <input
                                        type="date"
                                        value={data.fecha_entrega}
                                        onChange={(e) =>
                                            setData(
                                                'fecha_entrega',
                                                e.target.value,
                                            )
                                        }
                                        className={cn(
                                            CAMPO,
                                            'relative',
                                            FECHA_NATIVA,
                                        )}
                                    />
                                </ConIcono>
                            </Dato>
                            <div className="grid grid-cols-2 gap-3">
                                <Dato label="Camión" error={errors.camion}>
                                    <ConIcono icono="camion" lista>
                                        <input
                                            list="camiones"
                                            value={data.camion}
                                            onChange={(e) =>
                                                setData(
                                                    'camion',
                                                    e.target.value.toUpperCase(),
                                                )
                                            }
                                            placeholder="Patente"
                                            className={CAMPO}
                                        />
                                        <datalist id="camiones">
                                            {props.camiones.map((c) => (
                                                <option key={c} value={c} />
                                            ))}
                                        </datalist>
                                    </ConIcono>
                                </Dato>
                                <Dato label="Chofer" error={errors.chofer_id}>
                                    <ConIcono icono="usuario" lista>
                                        <select
                                            value={data.chofer_id}
                                            onChange={(e) =>
                                                setData(
                                                    'chofer_id',
                                                    e.target.value
                                                        ? Number(e.target.value)
                                                        : '',
                                                )
                                            }
                                            className={cn(
                                                CAMPO,
                                                'appearance-none',
                                            )}
                                        >
                                            <option value="">
                                                Sin asignar
                                            </option>
                                            {props.choferes.map((c) => (
                                                <option key={c.id} value={c.id}>
                                                    {c.name}
                                                </option>
                                            ))}
                                        </select>
                                    </ConIcono>
                                </Dato>
                            </div>
                            <Dato
                                label="Observaciones"
                                error={errors.observaciones}
                            >
                                <textarea
                                    rows={3}
                                    value={data.observaciones}
                                    onChange={(e) =>
                                        setData('observaciones', e.target.value)
                                    }
                                    placeholder="Algo que tenga que saber quien arma o entrega el pedido"
                                    className="w-full rounded-lg border border-linea bg-white px-3.5 py-3 text-[15px] text-tinta outline-none focus:border-verde disabled:bg-cabecera"
                                />
                            </Dato>
                        </fieldset>
                    </Tarjeta>

                    {cliente && (
                        <Tarjeta className="p-6">
                            <h2 className="text-[18px] leading-6 font-semibold text-tinta">
                                Dirección de entrega
                            </h2>
                            <p className="mt-1 text-[13px] text-tinta-2">
                                Datos de {cliente.nombre}. Se toman de la ficha
                                del cliente.
                            </p>
                            <dl className="mt-3 text-[13px]">
                                {[
                                    ['Dirección', cliente.direccion],
                                    ['Localidad', cliente.localidad],
                                    ['Provincia', cliente.provincia],
                                    [
                                        'Horario de atención',
                                        horario(
                                            cliente.horario_desde,
                                            cliente.horario_hasta,
                                        ),
                                    ],
                                ].map(([k, v]) => (
                                    <div
                                        key={k}
                                        className="flex justify-between border-b border-linea-suave py-2.5"
                                    >
                                        <dt className="text-tinta-2">{k}</dt>
                                        <dd className="font-semibold text-tinta">
                                            {v || '—'}
                                        </dd>
                                    </div>
                                ))}
                            </dl>
                        </Tarjeta>
                    )}
                </div>
            </div>

            {pedido && (
                <Confirmar
                    abierto={borrar}
                    onCerrar={() => setBorrar(false)}
                    titulo={`Eliminar el pedido ${numeroPedido(pedido.id)}`}
                    texto="Se borra el pedido con todos sus productos. Si ya había descontado stock, el stock vuelve al depósito."
                    accion={pedidos.destroy(pedido.id)}
                />
            )}
        </>
    );
}
