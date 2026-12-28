import { Head, usePage } from '@inertiajs/react';
import { Fragment, useState } from 'react';
import type { ComponentProps } from 'react';
import { VentanaAjuste } from '@/components/takmago/ajuste';
import { Icono } from '@/components/takmago/icono';
import {
    Boton,
    Buscador,
    Chip,
    Encabezado,
    Herramientas,
    Pie,
    SelectFiltro,
    Solapas,
    Tabla,
    Tarjeta,
    Td,
    Th,
} from '@/components/takmago/ui';
import type { Partes } from '@/lib/sistema';
import { juntar, partir, texto, unir, useSistema } from '@/lib/sistema';
import type { Producto } from '@/lib/takmago';
import {
    etiquetaProducto,
    cuando,
    desglose,
    diaSemana,
    diasDesde,
    fecha,
    fmt,
    palletsYCajones,
    plural,
} from '@/lib/takmago';
import { cn } from '@/lib/utils';
import stock from '@/routes/sistema/stock';

type Lote = {
    producto_id: number;
    deposito_id: number;
    fecha: string;
    /** Fecha de producción + 4 días (Avícola). */
    vence: string | null;
    cajones: number;
};
/** Un lote en "Editar stock" (Avícola); fecha null es un lote nuevo de hoy. */
type LoteEditado = {
    fecha: string | null;
    vence: string | null;
    /** Cajones al abrir la edición: solo se manda lo que cambió. */
    inicial: number;
    pallets: number;
    cajones: number;
};
type Ultimo = {
    producto_id: number;
    fecha: string;
    tipo: 'produccion' | 'pedido' | 'ajuste';
    detalle: string | null;
};

type Props = {
    deposito: number | null;
    tabs: { id: number; nombre: string; total: number }[];
    lotes: Lote[];
    ultimos: Ultimo[];
    productos: Producto[];
    insumos: number;
    actualizado: string;
};

/** Más de estos días en depósito: el lote se marca en rojo "por vencer" (Figma: «Más de 4 días»). */
const DIAS_VENCE = 4;
const TIPO: Record<Ultimo['tipo'], string> = {
    produccion: 'Producción',
    pedido: 'Pedido',
    ajuste: 'Ajuste manual',
};
const ORDEN = [
    { valor: 'codigo', label: 'Código' },
    { valor: 'nombre', label: 'Nombre' },
    { valor: 'stock', label: 'Más stock' },
    { valor: 'antiguedad', label: 'Más antiguo' },
];
const NUM = 'text-right';
const CAMPO =
    'h-9 w-20 rounded-lg border-[1.5px] border-verde bg-white px-3 text-right text-[14px] font-semibold text-tinta outline-none';

function cortaFecha(valor: string) {
    return fecha(valor).slice(0, 5);
}

/**
 * Cada lote arma sus propios pallets (no se mezclan fechas): el desglose suma el de cada lote,
 * así la fila coincide con lo que se ve al desplegarla.
 */
function enPallets(lotes: Lote[], porPallet: number | null) {
    return lotes.reduce(
        (acc, l) => {
            const d = desglose(l.cajones, porPallet);

            return {
                pallets: acc.pallets + d.pallets,
                cajones: acc.cajones + d.cajones,
            };
        },
        { pallets: 0, cajones: 0 },
    );
}

function diasTexto(dias: number) {
    return dias === 0 ? 'Hoy' : plural(dias, 'día', 'días');
}

/**
 * Recyclamen suma las partes de cada fila y arma pallets con los paquetes que juntan
 * ("3 pallets, 1 paquete y 330 unidades"); las unidades sueltas quedan sueltas, como en el Figma.
 */
function totalEnPartes(partes: Partes, productos: Producto[]): Partes {
    const porPallet = productos.find(
        (p) => p.cajones_por_pallet,
    )?.cajones_por_pallet;

    if (!porPallet) {
        return partes;
    }

    return {
        pallets: partes.pallets + Math.trunc(partes.bultos / porPallet),
        bultos: partes.bultos % porPallet,
        unidades: partes.unidades,
    };
}

export default function StockIndex({
    deposito,
    tabs,
    lotes,
    ultimos,
    productos,
    insumos,
    actualizado,
}: Props) {
    const { auth } = usePage().props;
    const sistema = useSistema();
    // Recyclamen: pallets, paquetes y unidades sueltas; sin lotes por fecha (el maple no vence) ni depósitos.
    const porUnidad = sistema.unidades.cuenta === 'unidad';
    const editable = auth.user.permisos.ajustes === 'editar';
    const [q, setQ] = useState('');
    const [orden, setOrden] = useState('codigo');
    const [abiertos, setAbiertos] = useState<number[]>([]);
    const [editando, setEditando] = useState<{
        id: number;
        deposito: number;
        pallets: number;
        /** Bultos: cajones o paquetes. */
        cajones: number;
        unidades: number;
        /** Avícola corrige lote por lote: así cada lote conserva su vencimiento para los pedidos. */
        lotes?: LoteEditado[];
    } | null>(null);
    const [porque, setPorque] = useState<Omit<
        ComponentProps<typeof VentanaAjuste>,
        'url' | 'onCerrar' | 'onListo'
    > | null>(null);
    const ultimoDe = new Map(ultimos.map((u) => [u.producto_id, u]));

    const filas = productos
        .map((p) => {
            const propios = lotes
                .filter((l) => l.producto_id === p.id)
                .sort((a, b) => a.fecha.localeCompare(b.fecha));
            const total = propios.reduce((s, l) => s + l.cajones, 0);
            // Pedidos cargados sin stock suficiente dejan el saldo en negativo: es lo que falta producir.
            const faltan = -propios
                .filter((l) => l.cajones < 0)
                .reduce((s, l) => s + l.cajones, 0);
            const conSaldo = propios.filter((l) => l.cajones > 0);
            const masViejo = conSaldo[0]?.fecha ?? null;
            // Lotes del mismo día en distintos depósitos se muestran juntos.
            const porFecha = [
                ...propios.reduce(
                    (m, l) => m.set(l.fecha, [...(m.get(l.fecha) ?? []), l]),
                    new Map<string, Lote[]>(),
                ),
            ];

            return {
                p,
                total,
                faltan,
                // El mínimo es del total: con un depósito elegido no se puede comparar.
                reponer:
                    !deposito &&
                    !!p.stock_minimo &&
                    total < juntar(sistema, { bultos: p.stock_minimo }, p),
                d: enPallets(propios, p.cajones_por_pallet),
                masViejo,
                vence:
                    sistema.vencimientos &&
                    masViejo !== null &&
                    diasDesde(masViejo) > DIAS_VENCE,
                porFecha,
                depositos: [...new Set(propios.map((l) => l.deposito_id))],
            };
        })
        .filter(
            ({ p }) =>
                !q ||
                `${p.codigo} ${p.nombre}`
                    .toLowerCase()
                    .includes(q.toLowerCase()),
        )
        .sort((a, b) => {
            if (orden === 'nombre') {
                return a.p.nombre.localeCompare(b.p.nombre);
            }

            if (orden === 'stock') {
                return b.total - a.total;
            }

            if (orden === 'antiguedad') {
                return (a.masViejo ?? '9999').localeCompare(
                    b.masViejo ?? '9999',
                );
            }

            return a.p.id - b.p.id;
        });

    const totales = filas.reduce(
        (acc, f) => ({
            pallets: acc.pallets + f.d.pallets,
            cajones: acc.cajones + f.d.cajones,
            total: acc.total + f.total,
        }),
        { pallets: 0, cajones: 0, total: 0 },
    );
    const partesTotales = totalEnPartes(
        filas.reduce<Partes>(
            (acc, f) => {
                const d = partir(sistema, f.total, f.p);

                return {
                    pallets: acc.pallets + d.pallets,
                    bultos: acc.bultos + d.bultos,
                    unidades: acc.unidades + d.unidades,
                };
            },
            { pallets: 0, bultos: 0, unidades: 0 },
        ),
        productos,
    );
    const textoTotal = porUnidad
        ? unir(sistema, partesTotales)
        : palletsYCajones(totales);
    const unidadTotal = porUnidad ? sistema.unidades.unidad[1] : 'cajones';
    const deLote = (l: LoteEditado, p: Producto) =>
        juntar(sistema, { pallets: l.pallets, bultos: l.cajones }, p);
    const nuevoTotal = (p: Producto) =>
        editando?.lotes
            ? editando.lotes.reduce((s, l) => s + deLote(l, p), 0)
            : editando
              ? juntar(
                    sistema,
                    {
                        pallets: editando.pallets,
                        bultos: editando.cajones,
                        unidades: editando.unidades,
                    },
                    p,
                )
              : 0;
    const enDeposito = (id: number, dep: number) =>
        lotes
            .filter((l) => l.producto_id === id && l.deposito_id === dep)
            .reduce((s, l) => s + l.cajones, 0);
    const editar = (p: Producto, dep: number) => {
        const d = partir(sistema, Math.max(0, enDeposito(p.id, dep)), p);
        const propios = lotes
            .filter(
                (l) =>
                    l.producto_id === p.id &&
                    l.deposito_id === dep &&
                    l.cajones !== 0,
            )
            .sort((a, b) => a.fecha.localeCompare(b.fecha));

        setEditando({
            id: p.id,
            deposito: dep,
            pallets: d.pallets,
            cajones: d.bultos,
            unidades: d.unidades,
            // Sin stock en el depósito: un lote nuevo de hoy. Un faltante (lote en negativo) se muestra en 0.
            lotes: sistema.vencimientos
                ? (propios.length
                      ? propios
                      : [{ fecha: null, vence: null, cajones: 0 }]
                  ).map((l) => {
                      const x = partir(sistema, Math.max(0, l.cajones), p);

                      return {
                          fecha: l.fecha,
                          vence: l.vence,
                          inicial: Math.max(0, l.cajones),
                          pallets: x.pallets,
                          cajones: x.bultos,
                      };
                  })
                : undefined,
        });
    };
    const cambiarLote = (i: number, cambios: Partial<LoteEditado>) =>
        editando &&
        setEditando({
            ...editando,
            lotes: editando.lotes?.map((l, j) =>
                j === i ? { ...l, ...cambios } : l,
            ),
        });
    const url = (dep?: number) =>
        stock.index.url({}, { query: dep ? { deposito: dep } : {} });
    const alternar = (id: number) =>
        setAbiertos((a) =>
            a.includes(id) ? a.filter((x) => x !== id) : [...a, id],
        );

    const guardar = () => {
        if (!editando) {
            return;
        }

        const p = productos.find((x) => x.id === editando.id);

        if (!p) {
            return;
        }

        const enTexto = (n: number) => texto(sistema, n, p, { pallets: true });
        // Avícola: cada lote que cambió. Recyclamen: el total, en la unidad en que se cuenta.
        const cambiados = editando.lotes?.filter(
            (l) => deLote(l, p) !== l.inicial,
        );
        const antes = enDeposito(p.id, editando.deposito);

        if (cambiados ? !cambiados.length : nuevoTotal(p) === antes) {
            setEditando(null);

            return;
        }

        setPorque({
            nombre: p.nombre,
            datos: {
                producto_id: editando.id,
                deposito_id: editando.deposito,
                ...(cambiados
                    ? {
                          lotes: cambiados.map((l) => ({
                              fecha: l.fecha,
                              cajones: deLote(l, p),
                          })),
                      }
                    : { cajones: nuevoTotal(p) }),
            },
            cambios: cambiados
                ? cambiados.map((l) => ({
                      lote: l.fecha
                          ? `Lote del ${cortaFecha(l.fecha)}`
                          : 'Lote nuevo de hoy',
                      antes: enTexto(
                          lotes.find(
                              (x) =>
                                  x.producto_id === p.id &&
                                  x.deposito_id === editando.deposito &&
                                  x.fecha === l.fecha,
                          )?.cajones ?? 0,
                      ),
                      despues: enTexto(deLote(l, p)),
                  }))
                : [{ antes: enTexto(antes), despues: enTexto(nuevoTotal(p)) }],
        });
    };

    const conFaltante = filas.filter((f) => f.faltan > 0).length;
    const paraReponer = filas.filter((f) => f.reponer).length;

    return (
        <>
            <Head title="Stock" />
            {porque && (
                <VentanaAjuste
                    {...porque}
                    url={stock.ajustar.url()}
                    onCerrar={() => setPorque(null)}
                    onListo={() => {
                        setPorque(null);
                        setEditando(null);
                    }}
                />
            )}
            <Encabezado
                titulo="Stock"
                bajada={`${plural(productos.length, 'producto', 'productos')} · ${textoTotal} disponibles${conFaltante ? ` · ${plural(conFaltante, 'producto', 'productos')} con pedidos sin stock` : ''}${paraReponer ? ` · ${paraReponer} para reponer` : ''}`}
                accionesAbajo
                acciones={
                    <span className="text-[13px] leading-[17px] text-tinta-2">
                        Actualizado hoy, {actualizado}
                    </span>
                }
            />
            <Solapas
                items={[
                    {
                        label: 'Producto terminado',
                        total: productos.length,
                        href: stock.index.url(),
                        activa: true,
                    },
                    {
                        label: 'Insumos',
                        total: insumos,
                        href: stock.insumos.url(),
                        activa: false,
                    },
                ]}
            />
            {sistema.multiDeposito && (
                <Solapas
                    className="mt-6"
                    items={[
                        {
                            label: 'Todos',
                            total: productos.length,
                            href: url(),
                            activa: !deposito,
                        },
                        ...tabs.map((t) => ({
                            label: t.nombre,
                            total: t.total,
                            href: url(t.id),
                            activa: t.id === deposito,
                        })),
                    ]}
                />
            )}

            <Tarjeta className="mt-6">
                <Herramientas>
                    <Buscador
                        valor={q}
                        onBuscar={setQ}
                        placeholder="Buscar por código o nombre..."
                    />
                    <SelectFiltro
                        etiqueta="Ordenar"
                        valor={orden}
                        opciones={ORDEN}
                        onChange={setOrden}
                        className="sm:w-[240px]"
                    />
                </Herramientas>
                <Tabla>
                    <thead>
                        <tr>
                            {/* Anchos del Figma (600/180/180/200/300 de 1678) en proporción, para que se mantengan a 1366. */}
                            <Th
                                className={
                                    porUnidad ? 'w-[25.03%]' : 'w-[35.76%]'
                                }
                            >
                                Producto
                            </Th>
                            {porUnidad ? (
                                <>
                                    <Th className={cn(NUM, 'w-[10.73%]')}>
                                        Pallets
                                    </Th>
                                    <Th className={cn(NUM, 'w-[10.73%]')}>
                                        {sistema.unidades.bulto[1]}
                                    </Th>
                                    <Th className={cn(NUM, 'w-[10.73%]')}>
                                        {sistema.unidades.unidad[1]}
                                    </Th>
                                    <Th className={cn(NUM, 'w-[11.92%]')}>
                                        Total en {sistema.unidades.unidad[1]}
                                    </Th>
                                </>
                            ) : (
                                <>
                                    <Th className={cn(NUM, 'w-[10.73%]')}>
                                        Total pallets
                                    </Th>
                                    <Th className={cn(NUM, 'w-[10.73%]')}>
                                        Cajones
                                    </Th>
                                    <Th className={cn(NUM, 'w-[11.92%]')}>
                                        Total en cajones
                                    </Th>
                                </>
                            )}
                            <Th className="w-[17.88%]">Último movimiento</Th>
                            <Th />
                        </tr>
                    </thead>
                    <tbody>
                        {filas.map(
                            ({
                                p,
                                total,
                                faltan,
                                reponer,
                                d,
                                masViejo,
                                vence,
                                porFecha,
                                depositos,
                            }) => {
                                const partes = partir(sistema, total, p);
                                const u = ultimoDe.get(p.id);
                                const abierto = abiertos.includes(p.id);
                                const enEdicion = editando?.id === p.id;
                                const editLotes = enEdicion
                                    ? editando.lotes
                                    : undefined;
                                const enTotal = enEdicion
                                    ? total -
                                      enDeposito(p.id, editando.deposito) +
                                      nuevoTotal(p)
                                    : total;
                                const campo = (
                                    clave: 'pallets' | 'cajones' | 'unidades',
                                    etiqueta: string,
                                    foco = false,
                                ) =>
                                    editando && (
                                        <input
                                            aria-label={etiqueta}
                                            type="number"
                                            min={0}
                                            value={editando[clave]}
                                            onChange={(e) =>
                                                setEditando({
                                                    ...editando,
                                                    [clave]: Math.max(
                                                        0,
                                                        Number(e.target.value),
                                                    ),
                                                })
                                            }
                                            className={CAMPO}
                                            autoFocus={foco}
                                        />
                                    );

                                return (
                                    <Fragment key={p.id}>
                                        <tr
                                            className={cn(
                                                enEdicion
                                                    ? 'bg-verde-50'
                                                    : vence && 'bg-red-100',
                                            )}
                                        >
                                            <Td>
                                                <span className="flex items-center gap-3">
                                                    {sistema.vencimientos && (
                                                        <button
                                                            type="button"
                                                            aria-expanded={
                                                                abierto
                                                            }
                                                            aria-label={
                                                                abierto
                                                                    ? `Ocultar fechas de ${p.nombre}`
                                                                    : `Ver fechas de ${p.nombre}`
                                                            }
                                                            onClick={() =>
                                                                alternar(p.id)
                                                            }
                                                            className="cursor-pointer text-tinta-2 hover:text-tinta"
                                                        >
                                                            <Icono
                                                                nombre={
                                                                    abierto
                                                                        ? 'chevron-arriba'
                                                                        : 'chevron-abajo'
                                                                }
                                                                size={16}
                                                            />
                                                        </button>
                                                    )}
                                                    <Chip
                                                        codigo={etiquetaProducto(
                                                            p,
                                                        )}
                                                        categoria={p.categoria}
                                                    />
                                                    <span className="min-w-0">
                                                        <span
                                                            className={cn(
                                                                'block font-semibold',
                                                                vence &&
                                                                    'text-red-700',
                                                            )}
                                                        >
                                                            {p.nombre}
                                                        </span>
                                                        <span className="mt-0.5 block text-[12px] leading-4 text-tinta-2">
                                                            {p.descripcion}
                                                        </span>
                                                    </span>
                                                    {vence && masViejo && (
                                                        <span className="inline-flex h-[23px] items-center gap-1.5 rounded-full bg-red-100 pr-2.5 pl-2 text-[12px] leading-[normal] font-semibold whitespace-nowrap text-red-700">
                                                            <Icono
                                                                nombre="calendario"
                                                                size={12}
                                                            />
                                                            Más de {DIAS_VENCE}{' '}
                                                            días · desde{' '}
                                                            {cortaFecha(
                                                                masViejo,
                                                            )}
                                                        </span>
                                                    )}
                                                </span>
                                            </Td>
                                            {porUnidad ? (
                                                <>
                                                    <Td
                                                        className={cn(
                                                            NUM,
                                                            'font-semibold',
                                                        )}
                                                    >
                                                        {enEdicion
                                                            ? campo(
                                                                  'pallets',
                                                                  'Pallets',
                                                                  true,
                                                              )
                                                            : fmt(
                                                                  partes.pallets,
                                                              )}
                                                    </Td>
                                                    <Td
                                                        className={cn(
                                                            NUM,
                                                            'font-semibold',
                                                        )}
                                                    >
                                                        {enEdicion
                                                            ? campo(
                                                                  'cajones',
                                                                  sistema
                                                                      .unidades
                                                                      .bulto[1],
                                                              )
                                                            : fmt(
                                                                  partes.bultos,
                                                              )}
                                                    </Td>
                                                    <Td
                                                        className={cn(
                                                            NUM,
                                                            'font-semibold',
                                                        )}
                                                    >
                                                        {enEdicion
                                                            ? campo(
                                                                  'unidades',
                                                                  sistema
                                                                      .unidades
                                                                      .unidad[1],
                                                              )
                                                            : fmt(
                                                                  partes.unidades,
                                                              )}
                                                    </Td>
                                                </>
                                            ) : (
                                                <>
                                                    <Td
                                                        className={cn(
                                                            NUM,
                                                            'font-semibold',
                                                        )}
                                                    >
                                                        {enEdicion &&
                                                        !editLotes ? (
                                                            <input
                                                                aria-label="Pallets"
                                                                type="number"
                                                                min={0}
                                                                value={
                                                                    editando.pallets
                                                                }
                                                                onChange={(e) =>
                                                                    setEditando(
                                                                        {
                                                                            ...editando,
                                                                            pallets:
                                                                                Math.max(
                                                                                    0,
                                                                                    Number(
                                                                                        e
                                                                                            .target
                                                                                            .value,
                                                                                    ),
                                                                                ),
                                                                        },
                                                                    )
                                                                }
                                                                className={
                                                                    CAMPO
                                                                }
                                                                autoFocus
                                                            />
                                                        ) : (
                                                            fmt(
                                                                editLotes
                                                                    ? editLotes.reduce(
                                                                          (
                                                                              s,
                                                                              l,
                                                                          ) =>
                                                                              s +
                                                                              l.pallets,
                                                                          0,
                                                                      )
                                                                    : d.pallets,
                                                            )
                                                        )}
                                                    </Td>
                                                    <Td
                                                        className={cn(
                                                            NUM,
                                                            'font-semibold',
                                                        )}
                                                    >
                                                        {enEdicion &&
                                                        !editLotes ? (
                                                            <input
                                                                aria-label="Cajones"
                                                                type="number"
                                                                min={0}
                                                                value={
                                                                    editando.cajones
                                                                }
                                                                onChange={(e) =>
                                                                    setEditando(
                                                                        {
                                                                            ...editando,
                                                                            cajones:
                                                                                Math.max(
                                                                                    0,
                                                                                    Number(
                                                                                        e
                                                                                            .target
                                                                                            .value,
                                                                                    ),
                                                                                ),
                                                                        },
                                                                    )
                                                                }
                                                                className={
                                                                    CAMPO
                                                                }
                                                            />
                                                        ) : (
                                                            fmt(
                                                                editLotes
                                                                    ? editLotes.reduce(
                                                                          (
                                                                              s,
                                                                              l,
                                                                          ) =>
                                                                              s +
                                                                              l.cajones,
                                                                          0,
                                                                      )
                                                                    : d.cajones,
                                                            )
                                                        )}
                                                    </Td>
                                                </>
                                            )}
                                            <Td
                                                className={cn(NUM, 'font-bold')}
                                            >
                                                {fmt(enTotal)}
                                                {faltan > 0 && (
                                                    <span
                                                        title="Pedidos cargados sin stock suficiente"
                                                        className="mt-1 block text-[11px] leading-[14px] font-semibold whitespace-nowrap text-red-700"
                                                    >
                                                        Faltan {fmt(faltan)}
                                                    </span>
                                                )}
                                                {reponer && (
                                                    <span
                                                        title={`Está debajo del mínimo: ${fmt(p.stock_minimo ?? 0)} ${sistema.unidades.bulto[1]}`}
                                                        className="mt-1 block text-[11px] leading-[14px] font-semibold whitespace-nowrap text-amber-700"
                                                    >
                                                        Reponer
                                                    </span>
                                                )}
                                            </Td>
                                            <Td>
                                                {enEdicion &&
                                                !deposito &&
                                                sistema.multiDeposito ? (
                                                    <label className="relative block w-[180px]">
                                                        <span className="sr-only">
                                                            Depósito a editar
                                                        </span>
                                                        <select
                                                            value={
                                                                editando.deposito
                                                            }
                                                            onChange={(e) =>
                                                                editar(
                                                                    p,
                                                                    Number(
                                                                        e.target
                                                                            .value,
                                                                    ),
                                                                )
                                                            }
                                                            className="h-9 w-full cursor-pointer appearance-none rounded-lg border-[1.5px] border-verde bg-white pr-8 pl-3 text-[13px] font-medium text-tinta outline-none"
                                                        >
                                                            {tabs.map((t) => (
                                                                <option
                                                                    key={t.id}
                                                                    value={t.id}
                                                                >
                                                                    {t.nombre}
                                                                </option>
                                                            ))}
                                                        </select>
                                                        <Icono
                                                            nombre="chevron-abajo"
                                                            size={16}
                                                            className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-tinta-2"
                                                        />
                                                    </label>
                                                ) : u ? (
                                                    <>
                                                        <span className="block font-medium text-grafito">
                                                            {cuando(u.fecha)}
                                                        </span>
                                                        <span className="mt-0.5 block truncate text-[12px] leading-4 text-tinta-2">
                                                            {[
                                                                TIPO[u.tipo],
                                                                u.detalle,
                                                            ]
                                                                .filter(Boolean)
                                                                .join(' · ')}
                                                        </span>
                                                    </>
                                                ) : (
                                                    <span className="text-tinta-3">
                                                        Sin movimientos
                                                    </span>
                                                )}
                                            </Td>
                                            <Td className="pr-5 text-right whitespace-nowrap">
                                                {editable &&
                                                    (enEdicion ? (
                                                        <span className="inline-flex items-center gap-2">
                                                            <Boton
                                                                variante="secundario"
                                                                onClick={() =>
                                                                    setEditando(
                                                                        null,
                                                                    )
                                                                }
                                                            >
                                                                Cancelar
                                                            </Boton>
                                                            <Boton
                                                                icono="check"
                                                                onClick={
                                                                    guardar
                                                                }
                                                            >
                                                                Guardar
                                                            </Boton>
                                                        </span>
                                                    ) : (
                                                        <Boton
                                                            variante="secundario"
                                                            icono="editar"
                                                            onClick={() =>
                                                                editar(
                                                                    p,
                                                                    // En "Todos" abre el depósito donde más stock tiene el producto.
                                                                    deposito ??
                                                                        [
                                                                            ...depositos,
                                                                        ].sort(
                                                                            (
                                                                                a,
                                                                                b,
                                                                            ) =>
                                                                                enDeposito(
                                                                                    p.id,
                                                                                    b,
                                                                                ) -
                                                                                enDeposito(
                                                                                    p.id,
                                                                                    a,
                                                                                ),
                                                                        )[0] ??
                                                                        tabs[0]
                                                                            .id,
                                                                )
                                                            }
                                                        >
                                                            Editar stock
                                                        </Boton>
                                                    ))}
                                            </Td>
                                        </tr>
                                        {(abierto || editLotes) && (
                                            <>
                                                <tr className="border-b border-linea-suave bg-gris">
                                                    <th className="h-[34px] pl-[100px] text-left text-[11px] leading-[normal] font-semibold tracking-[0.04em] text-tinta-3 uppercase">
                                                        Fecha de producción
                                                    </th>
                                                    <th className="pr-2 pl-4 text-right text-[11px] leading-[normal] font-semibold tracking-[0.04em] text-tinta-3 uppercase">
                                                        Total pallets
                                                    </th>
                                                    <th className="pr-2 pl-4 text-right text-[11px] leading-[normal] font-semibold tracking-[0.04em] text-tinta-3 uppercase">
                                                        Cajones
                                                    </th>
                                                    <th className="pr-2 pl-4 text-right text-[11px] leading-[normal] font-semibold tracking-[0.04em] text-tinta-3 uppercase">
                                                        Total en cajones
                                                    </th>
                                                    <th
                                                        className="pl-4 text-left text-[11px] leading-[normal] font-semibold tracking-[0.04em] text-tinta-3 uppercase"
                                                        colSpan={2}
                                                    >
                                                        Días en stock · Vence
                                                    </th>
                                                </tr>
                                                {editLotes?.map((l, i) => (
                                                    <tr
                                                        key={l.fecha ?? 'nuevo'}
                                                        className="h-[52px] border-b border-linea-suave bg-verde-50"
                                                    >
                                                        <td className="pl-[100px]">
                                                            <span className="flex items-center gap-2.5">
                                                                <Icono
                                                                    nombre="calendario"
                                                                    size={14}
                                                                    className="text-grafito"
                                                                />
                                                                <span className="text-[14px] leading-[normal] font-semibold text-tinta">
                                                                    {l.fecha
                                                                        ? fecha(
                                                                              l.fecha,
                                                                          )
                                                                        : 'Hoy'}
                                                                </span>
                                                                {l.fecha && (
                                                                    <span className="text-[12px] leading-[normal] text-tinta-2">
                                                                        {diasDesde(
                                                                            l.fecha,
                                                                        ) === 0
                                                                            ? 'Hoy'
                                                                            : diaSemana(
                                                                                  l.fecha,
                                                                              )}
                                                                    </span>
                                                                )}
                                                            </span>
                                                        </td>
                                                        {(
                                                            [
                                                                [
                                                                    'pallets',
                                                                    'Pallets',
                                                                ],
                                                                [
                                                                    'cajones',
                                                                    'Cajones',
                                                                ],
                                                            ] as const
                                                        ).map(
                                                            ([
                                                                clave,
                                                                etiqueta,
                                                            ]) => (
                                                                <td
                                                                    key={clave}
                                                                    className={cn(
                                                                        NUM,
                                                                        'pr-2 pl-4',
                                                                    )}
                                                                >
                                                                    <input
                                                                        aria-label={`${etiqueta} del lote ${l.fecha ? fecha(l.fecha) : 'de hoy'}`}
                                                                        type="number"
                                                                        min={0}
                                                                        value={
                                                                            l[
                                                                                clave
                                                                            ]
                                                                        }
                                                                        onChange={(
                                                                            e,
                                                                        ) =>
                                                                            cambiarLote(
                                                                                i,
                                                                                {
                                                                                    [clave]:
                                                                                        Math.max(
                                                                                            0,
                                                                                            Number(
                                                                                                e
                                                                                                    .target
                                                                                                    .value,
                                                                                            ),
                                                                                        ),
                                                                                },
                                                                            )
                                                                        }
                                                                        className={
                                                                            CAMPO
                                                                        }
                                                                        autoFocus={
                                                                            i ===
                                                                                0 &&
                                                                            clave ===
                                                                                'pallets'
                                                                        }
                                                                    />
                                                                </td>
                                                            ),
                                                        )}
                                                        <td
                                                            className={cn(
                                                                NUM,
                                                                'pr-2 pl-4 text-[14px] leading-[normal] font-semibold',
                                                            )}
                                                        >
                                                            {fmt(deLote(l, p))}
                                                        </td>
                                                        <td
                                                            className="pl-4 text-[14px] text-tinta-2"
                                                            colSpan={2}
                                                        >
                                                            {l.fecha
                                                                ? diasTexto(
                                                                      diasDesde(
                                                                          l.fecha,
                                                                      ),
                                                                  )
                                                                : 'Lote nuevo'}
                                                            {l.vence &&
                                                                ` · vence el ${cortaFecha(l.vence)}`}
                                                        </td>
                                                    </tr>
                                                ))}
                                                {!editLotes &&
                                                    porFecha.map(
                                                        ([f, delDia]) => {
                                                            const cajones =
                                                                delDia.reduce(
                                                                    (s, l) =>
                                                                        s +
                                                                        l.cajones,
                                                                    0,
                                                                );
                                                            const vence =
                                                                delDia[0].vence;
                                                            const dias =
                                                                diasDesde(f);
                                                            const rojo =
                                                                cajones > 0 &&
                                                                dias >
                                                                    DIAS_VENCE;
                                                            const dl =
                                                                enPallets(
                                                                    delDia,
                                                                    p.cajones_por_pallet,
                                                                );

                                                            return (
                                                                <tr
                                                                    key={f}
                                                                    className={cn(
                                                                        'h-[52px] border-b border-linea-suave',
                                                                        rojo
                                                                            ? 'bg-red-100'
                                                                            : 'bg-gris',
                                                                    )}
                                                                >
                                                                    <td className="pl-[100px]">
                                                                        <span className="flex items-center gap-2.5">
                                                                            <Icono
                                                                                nombre="calendario"
                                                                                size={
                                                                                    14
                                                                                }
                                                                                className={
                                                                                    rojo
                                                                                        ? 'text-red-700'
                                                                                        : 'text-grafito'
                                                                                }
                                                                            />
                                                                            <span
                                                                                className={cn(
                                                                                    'text-[14px] leading-[normal] font-semibold',
                                                                                    rojo
                                                                                        ? 'text-red-700'
                                                                                        : 'text-tinta',
                                                                                )}
                                                                            >
                                                                                {fecha(
                                                                                    f,
                                                                                )}
                                                                            </span>
                                                                            <span className="text-[12px] leading-[normal] text-tinta-2">
                                                                                {dias ===
                                                                                0
                                                                                    ? 'Hoy'
                                                                                    : diaSemana(
                                                                                          f,
                                                                                      )}
                                                                            </span>
                                                                        </span>
                                                                    </td>
                                                                    <td
                                                                        className={cn(
                                                                            NUM,
                                                                            'pr-2 pl-4 text-[14px] leading-[normal] font-semibold',
                                                                        )}
                                                                    >
                                                                        {fmt(
                                                                            dl.pallets,
                                                                        )}
                                                                    </td>
                                                                    <td
                                                                        className={cn(
                                                                            NUM,
                                                                            'pr-2 pl-4 text-[14px] leading-[normal] font-semibold',
                                                                        )}
                                                                    >
                                                                        {fmt(
                                                                            dl.cajones,
                                                                        )}
                                                                    </td>
                                                                    <td
                                                                        className={cn(
                                                                            NUM,
                                                                            'pr-2 pl-4 text-[14px] leading-[normal] font-semibold',
                                                                        )}
                                                                    >
                                                                        {fmt(
                                                                            cajones,
                                                                        )}
                                                                    </td>
                                                                    <td
                                                                        className="pl-4 text-[14px]"
                                                                        colSpan={
                                                                            2
                                                                        }
                                                                    >
                                                                        {rojo ? (
                                                                            <span className="inline-flex h-[23px] items-center rounded-full bg-red-100 px-2.5 text-[12px] font-semibold text-red-700">
                                                                                {diasTexto(
                                                                                    dias,
                                                                                )}{' '}
                                                                                ·
                                                                                {vence
                                                                                    ? ` venció el ${cortaFecha(vence)}`
                                                                                    : ' por vencer'}
                                                                            </span>
                                                                        ) : cajones <
                                                                          0 ? (
                                                                            <span className="text-[12px] font-semibold text-red-700">
                                                                                Falta
                                                                                cargar
                                                                                producción
                                                                            </span>
                                                                        ) : (
                                                                            <span className="text-tinta-2">
                                                                                {diasTexto(
                                                                                    dias,
                                                                                )}
                                                                                {vence &&
                                                                                    ` · vence el ${cortaFecha(vence)}`}
                                                                            </span>
                                                                        )}
                                                                    </td>
                                                                </tr>
                                                            );
                                                        },
                                                    )}
                                                {!porFecha.length &&
                                                    !editLotes && (
                                                        <tr className="bg-gris">
                                                            <td
                                                                colSpan={6}
                                                                className="h-[52px] pl-[100px] text-[13px] text-tinta-2"
                                                            >
                                                                Sin stock en
                                                                este depósito.
                                                            </td>
                                                        </tr>
                                                    )}
                                            </>
                                        )}
                                    </Fragment>
                                );
                            },
                        )}
                    </tbody>
                </Tabla>
                <Pie
                    izquierda={`Mostrando ${plural(filas.length, 'producto', 'productos')}`}
                    derecha={`Total en stock: ${textoTotal} (${fmt(totales.total)} ${unidadTotal})`}
                />
            </Tarjeta>
        </>
    );
}
