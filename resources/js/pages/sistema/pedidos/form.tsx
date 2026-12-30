import { Head, useForm, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { Icono } from '@/components/takmago/icono';
import type { NombreIcono } from '@/components/takmago/icono';
import { SelectorProducto } from '@/components/takmago/selector-producto';
import {
    Badge,
    Boton,
    BotonIcono,
    Campo,
    Confirmar,
    Encabezado,
    FECHA_NATIVA,
    Tabla,
    Tarjeta,
    TarjetaTitulo,
    Td,
    Th,
} from '@/components/takmago/ui';
import type { Cliente, Deposito, Opcion, Producto } from '@/lib/takmago';
import {
    COLOR_ESTADO,
    fecha,
    fechaHoraLocal,
    fmt,
    hora,
    horario,
    numeroPedido,
    palletsYCajones,
    plural,
    resumen,
} from '@/lib/takmago';
import {
    cantidad,
    equivalencias,
    juntar,
    partir,
    useSistema,
} from '@/lib/sistema';
import { cn } from '@/lib/utils';
import escaneo from '@/routes/sistema/escaneo';
import pedidos from '@/routes/sistema/pedidos';

/**
 * Con un solo depósito (Recyclamen) el ítem no lleva depósito: el servidor lo completa. Una fila recién
 * agregada no tiene producto ni cantidad hasta que se eligen; las filas sin producto no se envían.
 */
type Item = {
    producto_id: number | null;
    deposito_id?: number;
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
    /** Los que se escanearon para este pedido. */
    pallets: { id: number; codigo: string; cajones: number }[];
    creador: { name: string } | null;
    /** Cancelaciones, con quién y por qué (el más nuevo primero). */
    historial: {
        id: number;
        accion: string;
        motivo: string;
        created_at: string;
        user: { name: string } | null;
    }[];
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
    /** Vencimientos en stock para elegir, por "producto-deposito", con sus cajones libres (Avícola). */
    vencimientos: Record<string, { vence: string; disponibles: number }[]>;
};

const CAMPO =
    'h-12 w-full rounded-lg border border-borde bg-white pr-[42px] pl-[42px] text-[15px] leading-5 text-tinta outline-none focus:border-verde disabled:bg-cabecera';
const CELDA =
    'h-9 w-[72px] rounded-lg border border-borde bg-white px-3 text-right text-[14px] leading-[18px] font-semibold text-tinta outline-none focus:border-verde disabled:bg-cabecera';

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

function Formulario(props: Props) {
    const { pedido, productos, depositos } = props;
    const { auth } = usePage().props;
    const sistema = useSistema();
    // Avícola elige depósito y vencimiento (de los lotes en stock) por producto y cuenta en cajones; Recyclamen sale de un solo
    // depósito y se carga en pallets, paquetes o unidades (los tres campos se completan entre sí).
    const varios = sistema.multiDeposito;
    const [bultos, unidadesTxt] = [
        sistema.unidades.bulto[1],
        sistema.unidades.unidad[1],
    ];
    const editable = auth.user.permisos.pedidos === 'editar';
    // Lo que ya salió del depósito no cambia de productos: solo cambia de estado (cancelarlo o borrarlo devuelve el stock).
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
    const puedeEscanear =
        auth.user.permisos.escaneo === 'editar' &&
        !salio &&
        pedido?.estado !== 'cancelado';
    const [borrar, setBorrar] = useState(false);
    // Fila agregada con «Agregar producto»: su selector se abre solo.
    const [nueva, setNueva] = useState<number | null>(null);
    const filaVacia = (): Item => ({
        producto_id: null,
        ...(varios ? { deposito_id: depositoInicial } : {}),
        cajones: 0,
        vencimiento: null,
    });

    // Un pedido nuevo arranca vacío: sin cliente, vendedor ni fecha de entrega, y con una fila sin producto.
    // Solo la fecha del pedido (hoy) y el estado (pendiente) vienen puestos.
    const form = useForm({
        cliente_id: pedido?.cliente_id ?? '',
        vendedor_id: pedido?.vendedor_id ?? '',
        chofer_id: pedido?.chofer_id ?? '',
        camion: pedido?.camion ?? '',
        estado: pedido?.estado ?? 'pendiente',
        fecha: fechaHoraLocal(pedido?.fecha),
        fecha_entrega: pedido?.fecha_entrega ?? '',
        lugar_entrega: pedido?.lugar_entrega ?? '',
        observaciones: pedido?.observaciones ?? '',
        // Cancelar pide siempre un motivo.
        motivo: '',
        items: pedido
            ? pedido.items.map(
                  ({ producto_id, deposito_id, cajones, vencimiento }) => ({
                      producto_id,
                      ...(varios ? { deposito_id } : {}),
                      cajones,
                      vencimiento,
                  }),
              )
            : [filaVacia()],
    });
    const { data, setData, errors } = form;
    const cliente = props.clientes.find(
        (c) => c.id === Number(data.cliente_id),
    );
    const conProducto = data.items.filter(
        (it): it is Item & { producto_id: number } => it.producto_id !== null,
    );
    const total = resumen(conProducto, productos);
    // Recyclamen: pallets y paquetes armados producto por producto, y el total en unidades.
    const totalPartes = data.items.reduce(
        (acc, it) => {
            const p = porId.get(Number(it.producto_id));
            const partes = partir(sistema, Number(it.cajones), p);

            return {
                pallets: acc.pallets + partes.pallets,
                bultos: acc.bultos + partes.bultos,
                unidades: acc.unidades + Number(it.cajones),
            };
        },
        { pallets: 0, bultos: 0, unidades: 0 },
    );
    const porPalletGeneral = productos.find(
        (p) => p.cajones_por_pallet,
    )?.cajones_por_pallet;
    // Disponible de un producto: en un solo depósito se suma lo de ese producto (la clave es producto-depósito).
    const disponibleDe = (it: Item) =>
        varios
            ? (props.disponibles[`${it.producto_id}-${it.deposito_id}`] ?? 0)
            : Object.entries(props.disponibles)
                  .filter(([k]) => k.startsWith(`${it.producto_id}-`))
                  .reduce((a, [, v]) => a + v, 0);

    // Filas que piden más de lo que hay: el pedido se guarda igual y queda marcado «Falta stock».
    const sinStock = data.items.filter(
        (it) => it.producto_id && Number(it.cajones) > disponibleDe(it),
    ).length;

    // Por defecto sale la producción más vieja con cajones libres; se cambia a mano (p. ej. a un cliente
    // nuevo darle lo más reciente). Los lotes llegan ordenados del más viejo al más nuevo.
    const masViejo = (
        productoId: number | null,
        depositoId: number | null | undefined,
    ) =>
        props.vencimientos[`${productoId}-${depositoId}`]?.find(
            (l) => l.disponibles > 0,
        )?.vence ?? null;
    const cambiarItem = (i: number, cambios: Partial<Item>) =>
        setData(
            'items',
            data.items.map((it, j) => (j === i ? { ...it, ...cambios } : it)),
        );
    const agregar = () => {
        setNueva(data.items.length);
        setData('items', [...data.items, filaVacia()]);
    };
    // Elegido el producto, el foco pasa a la cantidad que se carga primero: cajones o paquetes.
    const aLaCantidad = (i: number) =>
        document.getElementById(`pedido-cantidad-${i}`)?.focus();
    const guardar = () => {
        // Las filas que quedaron sin producto no se envían; si no queda ninguna, el servidor pide al menos una.
        form.transform((d) => ({
            ...d,
            items: d.items.filter((it) => it.producto_id !== null),
        }));

        return pedido
            ? form.put(pedidos.update.url({ pedido: pedido.id }), {
                  preserveScroll: true,
              })
            : form.post(pedidos.store.url());
    };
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
                        : varios
                          ? 'Elegí el cliente, los productos y de qué depósito sale cada uno'
                          : 'Elegí el cliente y los productos del pedido'
                }
                acciones={
                    editable && (
                        <>
                            {pedido && (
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

            {editable && !salio && sinStock > 0 && (
                <div
                    role="status"
                    className="mt-6 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] leading-[18px] text-amber-900"
                >
                    <b>No alcanza el stock</b> para{' '}
                    {sinStock === 1 ? 'un producto' : `${sinStock} productos`}{' '}
                    de este pedido. Se puede cargar igual: queda marcado «Falta
                    stock» en el listado para que el administrador decida.
                </div>
            )}

            {/* Columna de datos: 520 de 1680 en el Figma, en proporción. */}
            <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_30.95%]">
                <Tarjeta>
                    <TarjetaTitulo
                        titulo="Productos del pedido"
                        bajada={
                            // El texto de Recyclamen es largo: se corta en dos renglones para que «Agregar producto» quede a la derecha.
                            <span
                                className={cn(
                                    'block',
                                    !varios && 'max-w-[560px]',
                                )}
                            >
                                {salio
                                    ? `${plural(conProducto.length, 'producto', 'productos')} · ya salió del depósito: los productos no se cambian`
                                    : varios
                                      ? `${plural(conProducto.length, 'producto', 'productos')} · los cajones completan pallets y maples`
                                      : `${plural(conProducto.length, 'producto', 'productos')} · podés cambiar los pallets, los ${bultos}, las ${unidadesTxt} o quitar productos${porPalletGeneral ? ` · 1 pallet = ${plural(porPalletGeneral, sistema.unidades.bulto[0], bultos)}` : ''}`}
                            </span>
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
                            {varios ? (
                                <tr className="border-t border-linea">
                                    {/* Anchos del Figma (300/130/130/130/180/210/54 de 1134) en proporción. */}
                                    <Th className="w-[26.46%]">Producto</Th>
                                    <Th className="w-[11.46%] pr-6 text-right">
                                        Pallets
                                    </Th>
                                    <Th className="w-[11.46%] pr-6 text-right">
                                        Cajones
                                    </Th>
                                    <Th className="w-[11.46%] pr-6 text-right">
                                        Maples
                                    </Th>
                                    <Th className="w-[15.87%]">Vencimiento</Th>
                                    <Th className="w-[18.52%]">Depósito</Th>
                                    <Th />
                                </tr>
                            ) : (
                                <tr className="border-t border-linea">
                                    {/* Recyclamen (400/160/160/160/150/104 de 1134): sin depósito ni vencimiento. */}
                                    <Th className="w-[35.27%]">Producto</Th>
                                    <Th className="w-[14.11%] pr-6 text-right">
                                        Pallets
                                    </Th>
                                    <Th className="w-[14.11%] pr-6 text-right">
                                        {bultos}
                                    </Th>
                                    <Th className="w-[14.11%] pr-6 text-right">
                                        {unidadesTxt}
                                    </Th>
                                    <Th className="w-[13.23%] pr-6 text-right leading-[14px] whitespace-normal">
                                        {sistema.nombre} stock
                                    </Th>
                                    <Th />
                                </tr>
                            )}
                        </thead>
                        <tbody>
                            {data.items.map((it, i) => {
                                const p = porId.get(Number(it.producto_id));
                                const porPallet = p?.cajones_por_pallet ?? null;
                                const disponible = disponibleDe(it);
                                const falta = Number(it.cajones) > disponible;
                                const eq = equivalencias(
                                    sistema,
                                    Number(it.cajones),
                                    p,
                                );
                                const fijar = (
                                    que: 'pallets' | 'bultos' | 'unidades',
                                    valor: string,
                                ) =>
                                    cambiarItem(i, {
                                        cajones: juntar(
                                            sistema,
                                            {
                                                [que]: Math.max(
                                                    0,
                                                    Math.trunc(Number(valor)),
                                                ),
                                            },
                                            p,
                                        ),
                                    });
                                const quitar = !fijos && (
                                    <BotonIcono
                                        icono="papelera"
                                        label="Quitar producto"
                                        className="size-auto rounded p-0 hover:bg-transparent"
                                        onClick={() =>
                                            setData(
                                                'items',
                                                data.items.filter(
                                                    (_, j) => j !== i,
                                                ),
                                            )
                                        }
                                    />
                                );

                                return (
                                    <tr key={i}>
                                        <Td className="pr-4">
                                            <SelectorProducto
                                                productos={productos}
                                                valor={it.producto_id}
                                                disabled={fijos}
                                                abrirAlMontar={i === nueva}
                                                usados={
                                                    new Set(
                                                        data.items
                                                            .filter(
                                                                (_, j) =>
                                                                    j !== i,
                                                            )
                                                            .map(
                                                                (x) =>
                                                                    x.producto_id,
                                                            )
                                                            .filter(
                                                                (x) =>
                                                                    x !== null,
                                                            ),
                                                    )
                                                }
                                                disponible={(id) =>
                                                    disponibleDe({
                                                        ...it,
                                                        producto_id: id,
                                                    })
                                                }
                                                // En el pedido de Recyclamen el chip va en gris (así está en el Figma).
                                                colorChip={(x) =>
                                                    varios
                                                        ? x.categoria
                                                        : 'blanco'
                                                }
                                                conDescripcion={varios}
                                                onElegir={(id) => {
                                                    setNueva(null);
                                                    // Otro producto, otros lotes: arranca en el más viejo.
                                                    cambiarItem(i, {
                                                        producto_id: id,
                                                        vencimiento: masViejo(
                                                            id,
                                                            it.deposito_id,
                                                        ),
                                                    });
                                                }}
                                                onElegido={() => aLaCantidad(i)}
                                            />
                                        </Td>
                                        {varios ? (
                                            <>
                                                <Td className="pr-6 text-right">
                                                    <input
                                                        aria-label="Pallets"
                                                        type="number"
                                                        min={0}
                                                        step={0.5}
                                                        disabled={
                                                            fijos ||
                                                            !p ||
                                                            !porPallet
                                                        }
                                                        value={
                                                            porPallet &&
                                                            it.cajones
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
                                                                cajones:
                                                                    Math.round(
                                                                        Number(
                                                                            e
                                                                                .target
                                                                                .value,
                                                                        ) *
                                                                            porPallet,
                                                                    ),
                                                            })
                                                        }
                                                        className={CELDA}
                                                    />
                                                </Td>
                                                <Td className="pr-6 text-right">
                                                    <input
                                                        id={`pedido-cantidad-${i}`}
                                                        aria-label="Cajones"
                                                        type="number"
                                                        min={1}
                                                        disabled={fijos || !p}
                                                        value={it.cajones || ''}
                                                        onChange={(e) =>
                                                            cambiarItem(i, {
                                                                cajones:
                                                                    Math.max(
                                                                        0,
                                                                        Math.trunc(
                                                                            Number(
                                                                                e
                                                                                    .target
                                                                                    .value,
                                                                            ),
                                                                        ),
                                                                    ),
                                                            })
                                                        }
                                                        className={CELDA}
                                                    />
                                                </Td>
                                                <Td className="pr-6 text-right">
                                                    <span
                                                        className={cn(
                                                            CELDA,
                                                            'inline-flex items-center justify-end',
                                                        )}
                                                    >
                                                        {p
                                                            ? fmt(
                                                                  Number(
                                                                      it.cajones,
                                                                  ) *
                                                                      (p.maples_por_cajon ??
                                                                          0),
                                                              )
                                                            : '—'}
                                                    </span>
                                                </Td>
                                                <Td className="pr-4">
                                                    {/* Se elige entre los lotes en stock de ese producto y depósito; lo que ya salió conserva el suyo. */}
                                                    {(() => {
                                                        const lotes =
                                                            props.vencimientos[
                                                                `${it.producto_id}-${it.deposito_id}`
                                                            ] ?? [];
                                                        // El que ya tenía el pedido sigue en la lista aunque ese lote se haya terminado.
                                                        const opciones =
                                                            it.vencimiento &&
                                                            !lotes.some(
                                                                (l) =>
                                                                    l.vence ===
                                                                    it.vencimiento,
                                                            )
                                                                ? [
                                                                      {
                                                                          vence: it.vencimiento,
                                                                          disponibles: 0,
                                                                      },
                                                                      ...lotes,
                                                                  ]
                                                                : lotes;

                                                        if (
                                                            !it.producto_id ||
                                                            opciones.length ===
                                                                0
                                                        ) {
                                                            return (
                                                                <span className="inline-flex h-[30px] items-center text-[12px] leading-4 font-medium whitespace-nowrap text-tinta-2">
                                                                    {it.producto_id &&
                                                                    !salio
                                                                        ? 'Sin stock'
                                                                        : '—'}
                                                                </span>
                                                            );
                                                        }

                                                        return (
                                                            <label
                                                                className={cn(
                                                                    'relative inline-flex h-[30px] items-center gap-1.5 rounded-md border bg-white pr-2 pl-2.5 text-[12px] leading-4 font-medium whitespace-nowrap text-[#b8751a] focus-within:border-verde',
                                                                    errors[
                                                                        `items.${i}.vencimiento` as keyof typeof errors
                                                                    ]
                                                                        ? 'border-red-600'
                                                                        : 'border-linea',
                                                                )}
                                                            >
                                                                {it.vencimiento
                                                                    ? `Vence ${fecha(it.vencimiento)}`
                                                                    : 'Elegí vencimiento'}
                                                                <Icono
                                                                    nombre="chevron-abajo"
                                                                    size={14}
                                                                />
                                                                <select
                                                                    aria-label="Vencimiento"
                                                                    disabled={
                                                                        fijos
                                                                    }
                                                                    value={
                                                                        it.vencimiento ??
                                                                        ''
                                                                    }
                                                                    onChange={(
                                                                        e,
                                                                    ) =>
                                                                        cambiarItem(
                                                                            i,
                                                                            {
                                                                                vencimiento:
                                                                                    e
                                                                                        .target
                                                                                        .value ||
                                                                                    null,
                                                                            },
                                                                        )
                                                                    }
                                                                    className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-default"
                                                                >
                                                                    <option
                                                                        value=""
                                                                        disabled
                                                                    >
                                                                        Elegí
                                                                        vencimiento
                                                                    </option>
                                                                    {opciones.map(
                                                                        (l) => (
                                                                            <option
                                                                                key={
                                                                                    l.vence
                                                                                }
                                                                                value={
                                                                                    l.vence
                                                                                }
                                                                            >
                                                                                {`Vence ${fecha(l.vence)} · ${fmt(Math.max(0, l.disponibles))} disponibles`}
                                                                            </option>
                                                                        ),
                                                                    )}
                                                                </select>
                                                            </label>
                                                        );
                                                    })()}
                                                </Td>
                                                <Td className="pr-4">
                                                    <label className="relative flex h-8 w-full max-w-[170px] items-center rounded-lg border border-linea bg-white pr-8 pl-3 text-[13px] leading-[18px] font-medium focus-within:border-verde">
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
                                                            size={16}
                                                            className="absolute right-2.5 text-tinta-2"
                                                        />
                                                        <select
                                                            aria-label="Depósito"
                                                            disabled={fijos}
                                                            value={
                                                                it.deposito_id
                                                            }
                                                            onChange={(e) =>
                                                                cambiarItem(i, {
                                                                    deposito_id:
                                                                        Number(
                                                                            e
                                                                                .target
                                                                                .value,
                                                                        ),
                                                                    vencimiento:
                                                                        masViejo(
                                                                            it.producto_id,
                                                                            Number(
                                                                                e
                                                                                    .target
                                                                                    .value,
                                                                            ),
                                                                        ),
                                                                })
                                                            }
                                                            className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-default"
                                                        >
                                                            {depositos.map(
                                                                (d) => (
                                                                    <option
                                                                        key={
                                                                            d.id
                                                                        }
                                                                        value={
                                                                            d.id
                                                                        }
                                                                    >
                                                                        {
                                                                            d.nombre
                                                                        }
                                                                    </option>
                                                                ),
                                                            )}
                                                        </select>
                                                    </label>
                                                    <span
                                                        className={cn(
                                                            'mt-[5px] block text-[11px] leading-[14px]',
                                                            falta
                                                                ? 'font-semibold text-red-700'
                                                                : 'text-tinta-2',
                                                        )}
                                                    >
                                                        {!p
                                                            ? 'Elegí el producto'
                                                            : falta
                                                              ? `${fmt(Math.max(0, disponible))} disponibles · faltan ${fmt(Number(it.cajones) - Math.max(0, disponible))} (se carga igual)`
                                                              : `${fmt(Math.max(0, disponible))} disponibles`}
                                                    </span>
                                                </Td>
                                                <Td className="pr-5 text-right">
                                                    {quitar}
                                                </Td>
                                            </>
                                        ) : (
                                            <>
                                                <Td className="pr-6 text-right">
                                                    <input
                                                        aria-label="Pallets"
                                                        type="number"
                                                        min={0}
                                                        disabled={
                                                            fijos ||
                                                            !p?.cajones_por_pallet
                                                        }
                                                        value={
                                                            it.cajones
                                                                ? eq.pallets
                                                                : ''
                                                        }
                                                        onChange={(e) =>
                                                            fijar(
                                                                'pallets',
                                                                e.target.value,
                                                            )
                                                        }
                                                        className={CELDA}
                                                    />
                                                </Td>
                                                <Td className="pr-6 text-right">
                                                    <input
                                                        id={`pedido-cantidad-${i}`}
                                                        aria-label={bultos}
                                                        type="number"
                                                        min={0}
                                                        disabled={fijos || !p}
                                                        value={
                                                            it.cajones
                                                                ? eq.bultos
                                                                : ''
                                                        }
                                                        onChange={(e) =>
                                                            fijar(
                                                                'bultos',
                                                                e.target.value,
                                                            )
                                                        }
                                                        className={CELDA}
                                                    />
                                                </Td>
                                                <Td className="pr-6 text-right">
                                                    <input
                                                        aria-label={unidadesTxt}
                                                        type="number"
                                                        min={1}
                                                        disabled={fijos || !p}
                                                        value={
                                                            it.cajones
                                                                ? eq.unidades
                                                                : ''
                                                        }
                                                        onChange={(e) =>
                                                            fijar(
                                                                'unidades',
                                                                e.target.value,
                                                            )
                                                        }
                                                        className={CELDA}
                                                    />
                                                </Td>
                                                <Td
                                                    className={cn(
                                                        'pr-6 text-right',
                                                        falta &&
                                                            'font-semibold text-red-700',
                                                    )}
                                                >
                                                    {p
                                                        ? fmt(
                                                              Math.max(
                                                                  0,
                                                                  disponible,
                                                              ),
                                                          )
                                                        : '—'}
                                                </Td>
                                                <Td className="pr-5 text-right">
                                                    {quitar}
                                                </Td>
                                            </>
                                        )}
                                    </tr>
                                );
                            })}
                            {!data.items.length && (
                                <tr>
                                    <Td
                                        colSpan={varios ? 7 : 6}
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
                    <div className="flex min-h-[52px] flex-wrap items-center justify-between gap-x-4 bg-cabecera px-6 py-2 text-[14px] leading-[18px]">
                        <span className="font-semibold text-tinta">
                            Total del pedido
                        </span>
                        <span className="text-[15px] leading-5 font-bold text-tinta">
                            {varios
                                ? palletsYCajones(total)
                                : `${plural(totalPartes.pallets, 'pallet', 'pallets')} y ${cantidad(sistema, 'bulto', totalPartes.bultos)} · ${cantidad(sistema, 'unidad', totalPartes.unidades)}`}
                        </span>
                    </div>
                    {(puedeEscanear || !!pedido?.pallets.length) && (
                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-linea-suave px-4 py-4 text-[14px] leading-5 sm:px-6">
                            <p className="min-w-0 flex-1 text-grafito">
                                {pedido?.pallets.length ? (
                                    <>
                                        <b className="text-tinta">
                                            {plural(
                                                pedido.pallets.length,
                                                'pallet escaneado',
                                                'pallets escaneados',
                                            )}
                                            :
                                        </b>{' '}
                                        {pedido.pallets
                                            .map((p) => p.codigo)
                                            .join(', ')}
                                    </>
                                ) : pedido ? (
                                    'Al armarlo, escaneá la etiqueta de cada pallet: queda anotado cuál se llevó.'
                                ) : (
                                    'Después de crear el pedido vas a poder escanear los pallets que se lleva.'
                                )}
                            </p>
                            {pedido && puedeEscanear && (
                                <Boton
                                    variante="secundario"
                                    icono="escanear"
                                    // Con cambios sin guardar no: al salir de la pantalla se perderían.
                                    {...(form.isDirty
                                        ? {
                                              disabled: true,
                                              title: 'Primero guardá los cambios del pedido',
                                              className: 'opacity-50',
                                          }
                                        : {
                                              href: escaneo.index.url(
                                                  {},
                                                  {
                                                      query: {
                                                          pedido: pedido.id,
                                                      },
                                                  },
                                              ),
                                          })}
                                >
                                    Escanear pallets
                                </Boton>
                            )}
                        </div>
                    )}
                </Tarjeta>

                <div className="space-y-6">
                    <Tarjeta className="p-6">
                        <h2 className="text-[18px] leading-6 font-semibold text-tinta">
                            Datos generales
                        </h2>
                        <p className="mt-1 text-[14px] leading-[18px] text-tinta-2">
                            Podés editar cualquiera de estos datos.
                        </p>
                        <fieldset
                            disabled={!editable}
                            className="mt-4 space-y-4"
                        >
                            <Campo
                                label="Estado del pedido"
                                error={errors.estado}
                            >
                                <span className="relative flex h-12 items-center rounded-lg border border-borde bg-white px-3.5 focus-within:border-verde">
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
                            </Campo>
                            {data.estado === 'cancelado' &&
                                pedido?.estado !== 'cancelado' && (
                                    <Campo
                                        label="Motivo de la cancelación"
                                        error={errors.motivo}
                                    >
                                        <textarea
                                            value={data.motivo}
                                            onChange={(e) =>
                                                setData(
                                                    'motivo',
                                                    e.target.value,
                                                )
                                            }
                                            maxLength={500}
                                            placeholder="Ej.: el cliente lo dio de baja"
                                            className="block h-20 w-full resize-none rounded-lg border border-borde bg-white px-3.5 py-3 text-[15px] leading-5 text-tinta outline-none focus:border-verde"
                                        />
                                    </Campo>
                                )}
                            {!!pedido?.historial.length && (
                                <ul className="space-y-1.5 text-[13px] leading-[18px] text-tinta-2">
                                    {pedido.historial.map((h) => (
                                        <li key={h.id}>
                                            Cancelado el {fecha(h.created_at)}{' '}
                                            por {h.user?.name ?? '—'}:{' '}
                                            {h.motivo}
                                        </li>
                                    ))}
                                </ul>
                            )}
                            <Campo label="Cliente" error={errors.cliente_id}>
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
                            </Campo>
                            <Campo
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
                            </Campo>
                            <Campo label="Vendedor" error={errors.vendedor_id}>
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
                            </Campo>
                            <Campo
                                label="Fecha del pedido"
                                error={errors.fecha}
                            >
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
                            </Campo>
                            <Campo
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
                            </Campo>
                            <div className="grid grid-cols-2 gap-3">
                                <Campo label="Camión" error={errors.camion}>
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
                                </Campo>
                                <Campo label="Chofer" error={errors.chofer_id}>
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
                                </Campo>
                            </div>
                            <Campo
                                label="Observaciones"
                                error={errors.observaciones}
                            >
                                <textarea
                                    value={data.observaciones}
                                    onChange={(e) =>
                                        setData('observaciones', e.target.value)
                                    }
                                    placeholder="Algo que tenga que saber quien arma o entrega el pedido"
                                    className="block h-24 w-full resize-none rounded-lg border border-borde bg-white px-3.5 py-3 text-[15px] leading-5 text-tinta outline-none focus:border-verde disabled:bg-cabecera"
                                />
                            </Campo>
                        </fieldset>
                    </Tarjeta>

                    {cliente && (
                        <Tarjeta className="p-6">
                            <h2 className="text-[18px] leading-6 font-semibold text-tinta">
                                Dirección de entrega
                            </h2>
                            <p className="mt-1 text-[14px] leading-[18px] text-tinta-2">
                                Datos de {cliente.nombre}. Se toman de la ficha
                                del cliente.
                            </p>
                            <dl className="mt-2 text-[14px] leading-[18px]">
                                {[
                                    ['Dirección', cliente.direccion],
                                    ['Localidad', cliente.localidad],
                                    ['Provincia', cliente.provincia],
                                    [
                                        'Horario de apertura',
                                        horario(
                                            cliente.horario_desde,
                                            cliente.horario_hasta,
                                        ),
                                    ],
                                ].map(([k, v]) => (
                                    <div
                                        key={k}
                                        className="flex justify-between border-b border-linea-suave py-3"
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
                    texto="El pedido pasa a «Eliminados» con el motivo y quién lo borró. Si ya había descontado stock, el stock vuelve al depósito."
                    accion={pedidos.destroy({ pedido: pedido.id })}
                    motivo="Motivo de la eliminación"
                />
            )}
        </>
    );
}

/**
 * Al crear, el servidor redirige a la edición del pedido nuevo con el mismo componente: con otra key el
 * formulario se arma de cero con lo guardado, sin las filas vacías que quedaron del alta.
 */
export default function PedidoForm(props: Props) {
    return <Formulario key={props.pedido?.id ?? 'nuevo'} {...props} />;
}
