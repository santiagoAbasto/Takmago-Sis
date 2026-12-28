import { Head, usePage } from '@inertiajs/react';
import { Fragment, useState } from 'react';
import { VentanaAjuste } from '@/components/takmago/ajuste';
import { Icono } from '@/components/takmago/icono';
import {
    Boton,
    Buscador,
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
import {
    cantidadInsumo,
    fraccion,
    leerCantidad,
    useSistema,
} from '@/lib/sistema';
import { cuando, fecha, fmt, plural } from '@/lib/takmago';
import { cn } from '@/lib/utils';
import stock from '@/routes/sistema/stock';

type Insumo = {
    id: number;
    codigo: string;
    nombre: string;
    descripcion: string | null;
    categoria: string;
    unidad: string;
    stock_minimo: number | null;
};
type Ultimo = {
    insumo_id: number;
    fecha: string;
    tipo: 'ingreso' | 'consumo' | 'ajuste';
    detalle: string | null;
};

type Props = {
    deposito: number | null;
    tabs: { id: number; nombre: string; total: number }[];
    insumos: Insumo[];
    categorias: string[];
    saldos: Record<string, number>;
    porDeposito: { insumo_id: number; deposito_id: number; cantidad: number }[];
    ultimos: Ultimo[];
    productos: number;
};

const TIPO: Record<Ultimo['tipo'], string> = {
    ingreso: 'Ingreso',
    consumo: 'Consumo',
    ajuste: 'Ajuste manual',
};
const CAMPO =
    'h-9 w-24 rounded-lg border-[1.5px] border-verde bg-white px-3 text-right text-[14px] font-semibold text-tinta outline-none';

/** "2,5 pallets" y "1 pallet": la unidad va en singular cuando la cantidad es 1. */
function unidadDe(cantidad: number, unidad: string, hastaUno = false) {
    return (hastaUno ? Math.abs(cantidad) <= 1 : Math.abs(cantidad) === 1)
        ? unidad.replace(/es$/, '').replace(/s$/, '')
        : unidad;
}

export default function StockInsumos({
    deposito,
    tabs,
    insumos,
    categorias,
    saldos,
    porDeposito,
    ultimos,
    productos,
}: Props) {
    const { auth } = usePage().props;
    const sistema = useSistema();
    /**
     * Recyclamen (un solo depósito) lista los insumos sin agrupar, con la unidad en su columna y la cantidad
     * como en la planilla: "1/4 pallet", "1,5 tachos". Al editar se puede escribir 1/4, 1 1/2 o 3,5.
     */
    const planilla = !sistema.multiDeposito;
    const editable = auth.user.permisos.ajustes === 'editar';
    const [q, setQ] = useState('');
    const [categoria, setCategoria] = useState('');
    const [editando, setEditando] = useState<{
        id: number;
        deposito: number;
        cantidad: number;
        /** Lo escrito en Recyclamen, que admite fracciones. */
        texto: string;
    } | null>(null);
    const [pideMotivo, setPideMotivo] = useState(false);
    const ultimoDe = new Map(ultimos.map((u) => [u.insumo_id, u]));
    const visibles = insumos.filter(
        (i) =>
            (!categoria || i.categoria === categoria) &&
            (!q ||
                `${i.codigo} ${i.nombre}`
                    .toLowerCase()
                    .includes(q.toLowerCase())),
    );
    const sinDatos = insumos.filter((i) => !ultimoDe.has(i.id)).length;
    const url = (dep?: number) =>
        stock.insumos.url({}, { query: dep ? { deposito: dep } : {} });
    const enDeposito = (id: number, dep: number) =>
        porDeposito.find((s) => s.insumo_id === id && s.deposito_id === dep)
            ?.cantidad ?? 0;
    const editar = (id: number, dep: number) => {
        const cantidad = Math.max(0, enDeposito(id, dep));

        setEditando({
            id,
            deposito: dep,
            cantidad,
            texto: cantidad ? fraccion(cantidad) : '',
        });
    };
    const textoValido =
        !editando || !planilla || leerCantidad(editando.texto) !== null;
    const insumoEditado = insumos.find((i) => i.id === editando?.id);
    const antes = editando ? enDeposito(editando.id, editando.deposito) : 0;
    const nueva = !editando
        ? 0
        : planilla
          ? Math.max(0, leerCantidad(editando.texto) ?? 0)
          : editando.cantidad;
    const guardar = () => {
        if (!textoValido) {
            return;
        }

        if (nueva === antes) {
            setEditando(null);
        } else {
            setPideMotivo(true);
        }
    };

    return (
        <>
            <Head title="Stock de insumos" />
            {pideMotivo && editando && (
                <VentanaAjuste
                    url={stock.insumos.ajustar.url()}
                    datos={{
                        insumo_id: editando.id,
                        deposito_id: editando.deposito,
                        cantidad: nueva,
                    }}
                    nombre={insumoEditado?.nombre ?? ''}
                    cambios={[
                        {
                            antes: cantidadInsumo(
                                antes,
                                insumoEditado?.unidad ?? '',
                            ),
                            despues: cantidadInsumo(
                                nueva,
                                insumoEditado?.unidad ?? '',
                            ),
                        },
                    ]}
                    onCerrar={() => setPideMotivo(false)}
                    onListo={() => {
                        setPideMotivo(false);
                        setEditando(null);
                    }}
                />
            )}
            <Encabezado
                titulo="Stock"
                bajada={`${plural(insumos.length, 'insumo', 'insumos')} · ${plural(categorias.length, 'categoría', 'categorías')}`}
                accionesAbajo
                acciones={
                    ultimos.length > 0 && (
                        <span className="text-[13px] leading-[17px] text-tinta-2">
                            Actualizado{' '}
                            {planilla
                                ? fecha(
                                      ultimos
                                          .map((u) => u.fecha)
                                          .sort()
                                          .at(-1)!,
                                  )
                                : cuando(
                                      ultimos
                                          .map((u) => u.fecha)
                                          .sort()
                                          .at(-1)!,
                                  ).toLowerCase()}
                        </span>
                    )
                }
            />
            <Solapas
                items={[
                    {
                        label: 'Producto terminado',
                        total: productos,
                        href: stock.index.url(),
                        activa: false,
                    },
                    {
                        label: 'Insumos',
                        total: insumos.length,
                        href: stock.insumos.url(),
                        activa: true,
                    },
                ]}
            />
            {sistema.multiDeposito && (
                <Solapas
                    className="mt-6"
                    items={[
                        {
                            label: 'Todos',
                            total: insumos.length,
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
                        placeholder="Buscar insumo..."
                    />
                    <SelectFiltro
                        etiqueta="Categoría"
                        valor={categoria}
                        opciones={[
                            { valor: '', label: 'Todas' },
                            ...categorias.map((c) => ({ valor: c, label: c })),
                        ]}
                        onChange={setCategoria}
                        className="sm:w-[240px]"
                    />
                </Herramientas>
                <Tabla>
                    <thead>
                        {planilla ? (
                            <tr>
                                {/* Anchos del Figma de Recyclamen (620/180/200/300 de 1678). */}
                                <Th className="w-[36.95%]">Insumo</Th>
                                <Th className="w-[10.73%] text-right">
                                    Cantidad
                                </Th>
                                <Th className="w-[11.92%]">Unidad</Th>
                                <Th className="w-[17.88%]">
                                    Último movimiento
                                </Th>
                                <Th />
                            </tr>
                        ) : (
                            <tr>
                                {/* Anchos del Figma (600/240/260/300 de 1678) en proporción. */}
                                <Th className="w-[35.76%]">Insumo</Th>
                                <Th className="w-[14.3%]">Categoría</Th>
                                <Th className="w-[15.49%]">Cantidad</Th>
                                <Th className="w-[17.88%]">
                                    Último movimiento
                                </Th>
                                <Th />
                            </tr>
                        )}
                    </thead>
                    <tbody>
                        {(planilla ? [''] : categorias).map((c) => {
                            const lista = planilla
                                ? visibles
                                : visibles.filter((i) => i.categoria === c);

                            return (
                                lista.length > 0 && (
                                    <Fragment key={c}>
                                        {!planilla && (
                                            <tr className="h-[37px] border-b border-linea-suave bg-cabecera">
                                                <td
                                                    colSpan={5}
                                                    className="px-4 leading-[normal]"
                                                >
                                                    <span className="text-[13px] font-semibold text-tinta">
                                                        {c}
                                                    </span>
                                                    <span className="ml-2 text-[12px] text-tinta-2">
                                                        {plural(
                                                            lista.length,
                                                            'insumo',
                                                            'insumos',
                                                        )}
                                                    </span>
                                                </td>
                                            </tr>
                                        )}
                                        {lista.map((i) => {
                                            const cantidad = saldos[i.id];
                                            const u = ultimoDe.get(i.id);
                                            const enEdicion =
                                                editando?.id === i.id;
                                            // El mínimo es del total: con un depósito elegido no se puede comparar.
                                            const minimo = i.stock_minimo ?? 0;
                                            // Nunca cargado y sin mínimo: todavía no se controla, no avisa (igual que App\Support\Reposicion).
                                            const hay =
                                                cantidad ?? (minimo ? 0 : 1);
                                            const reponer =
                                                !deposito &&
                                                (hay <= 0 || hay < minimo);

                                            return (
                                                <tr
                                                    key={i.id}
                                                    className={cn(
                                                        enEdicion &&
                                                            'bg-verde-50',
                                                    )}
                                                >
                                                    <Td>
                                                        <span className="flex items-center gap-3">
                                                            <span className="inline-flex h-9 min-w-11 shrink-0 items-center justify-center rounded-lg bg-gris text-[13px] leading-[17px] font-bold text-grafito">
                                                                {i.codigo}
                                                            </span>
                                                            <span className="min-w-0">
                                                                <span className="block font-semibold">
                                                                    {i.nombre}
                                                                </span>
                                                                {reponer && (
                                                                    <span className="mt-0.5 block text-[12px] leading-4 font-semibold text-amber-700">
                                                                        Reponer:{' '}
                                                                        {minimo
                                                                            ? `mínimo ${cantidadInsumo(minimo, i.unidad)}`
                                                                            : 'sin stock'}
                                                                    </span>
                                                                )}
                                                                {!planilla && (
                                                                    <span className="mt-0.5 block truncate text-[12px] leading-4 text-tinta-2">
                                                                        {
                                                                            i.descripcion
                                                                        }
                                                                    </span>
                                                                )}
                                                            </span>
                                                        </span>
                                                    </Td>
                                                    {planilla ? (
                                                        <>
                                                            <Td className="text-right font-semibold whitespace-nowrap">
                                                                {enEdicion ? (
                                                                    <input
                                                                        aria-label={`Cantidad de ${i.nombre}`}
                                                                        inputMode="decimal"
                                                                        placeholder="1/4"
                                                                        value={
                                                                            editando.texto
                                                                        }
                                                                        onChange={(
                                                                            e,
                                                                        ) =>
                                                                            setEditando(
                                                                                {
                                                                                    ...editando,
                                                                                    texto: e
                                                                                        .target
                                                                                        .value,
                                                                                },
                                                                            )
                                                                        }
                                                                        onKeyDown={(
                                                                            e,
                                                                        ) => {
                                                                            if (
                                                                                e.key ===
                                                                                'Enter'
                                                                            ) {
                                                                                // Sin esto, el Enter cae también en el motivo.
                                                                                e.preventDefault();
                                                                                guardar();
                                                                            }
                                                                        }}
                                                                        className={cn(
                                                                            CAMPO,
                                                                            !textoValido &&
                                                                                'border-red-600',
                                                                        )}
                                                                        autoFocus
                                                                    />
                                                                ) : cantidad ? (
                                                                    <span
                                                                        className={
                                                                            cantidad <
                                                                            0
                                                                                ? 'text-red-700'
                                                                                : 'text-tinta'
                                                                        }
                                                                    >
                                                                        {fraccion(
                                                                            cantidad,
                                                                        )}
                                                                    </span>
                                                                ) : (
                                                                    '—'
                                                                )}
                                                            </Td>
                                                            <Td className="text-grafito">
                                                                {unidadDe(
                                                                    enEdicion
                                                                        ? (leerCantidad(
                                                                              editando.texto,
                                                                          ) ??
                                                                              2)
                                                                        : (cantidad ??
                                                                              2),
                                                                    i.unidad,
                                                                    true,
                                                                )}
                                                            </Td>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Td className="text-grafito">
                                                                {i.categoria}
                                                            </Td>
                                                            <Td className="whitespace-nowrap">
                                                                {enEdicion ? (
                                                                    <span className="flex items-center gap-2">
                                                                        <input
                                                                            aria-label={`Cantidad de ${i.nombre}`}
                                                                            type="number"
                                                                            min={
                                                                                0
                                                                            }
                                                                            step="0.5"
                                                                            value={
                                                                                editando.cantidad
                                                                            }
                                                                            onChange={(
                                                                                e,
                                                                            ) =>
                                                                                setEditando(
                                                                                    {
                                                                                        ...editando,
                                                                                        cantidad:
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
                                                                        <span className="text-tinta-2">
                                                                            {
                                                                                i.unidad
                                                                            }
                                                                        </span>
                                                                    </span>
                                                                ) : cantidad ? (
                                                                    <>
                                                                        <span
                                                                            className={cn(
                                                                                'font-semibold',
                                                                                cantidad <
                                                                                    0
                                                                                    ? 'text-red-700'
                                                                                    : 'text-tinta',
                                                                            )}
                                                                        >
                                                                            {fmt(
                                                                                cantidad,
                                                                            )}
                                                                        </span>
                                                                        <span className="ml-1.5 text-tinta-2">
                                                                            {unidadDe(
                                                                                cantidad,
                                                                                i.unidad,
                                                                            )}
                                                                        </span>
                                                                    </>
                                                                ) : (
                                                                    <span className="font-semibold text-tinta">
                                                                        —
                                                                    </span>
                                                                )}
                                                            </Td>
                                                        </>
                                                    )}
                                                    <Td>
                                                        {enEdicion &&
                                                        !deposito &&
                                                        sistema.multiDeposito ? (
                                                            <label className="relative block w-[180px]">
                                                                <span className="sr-only">
                                                                    Depósito a
                                                                    editar
                                                                </span>
                                                                <select
                                                                    value={
                                                                        editando.deposito
                                                                    }
                                                                    onChange={(
                                                                        e,
                                                                    ) =>
                                                                        editar(
                                                                            i.id,
                                                                            Number(
                                                                                e
                                                                                    .target
                                                                                    .value,
                                                                            ),
                                                                        )
                                                                    }
                                                                    className="h-9 w-full cursor-pointer appearance-none rounded-lg border-[1.5px] border-verde bg-white pr-8 pl-3 text-[13px] font-medium text-tinta outline-none"
                                                                >
                                                                    {tabs.map(
                                                                        (t) => (
                                                                            <option
                                                                                key={
                                                                                    t.id
                                                                                }
                                                                                value={
                                                                                    t.id
                                                                                }
                                                                            >
                                                                                {
                                                                                    t.nombre
                                                                                }
                                                                            </option>
                                                                        ),
                                                                    )}
                                                                </select>
                                                                <Icono
                                                                    nombre="chevron-abajo"
                                                                    size={16}
                                                                    className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-tinta-2"
                                                                />
                                                            </label>
                                                        ) : u && planilla ? (
                                                            <span className="font-medium text-grafito">
                                                                {fecha(u.fecha)}
                                                            </span>
                                                        ) : u ? (
                                                            <>
                                                                <span className="block font-medium text-grafito">
                                                                    {cuando(
                                                                        u.fecha,
                                                                    )}
                                                                </span>
                                                                <span className="mt-0.5 block truncate text-[12px] leading-4 text-tinta-2">
                                                                    {[
                                                                        TIPO[
                                                                            u
                                                                                .tipo
                                                                        ],
                                                                        u.detalle,
                                                                    ]
                                                                        .filter(
                                                                            Boolean,
                                                                        )
                                                                        .join(
                                                                            ' · ',
                                                                        )}
                                                                </span>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <span className="block font-medium text-grafito">
                                                                    Sin
                                                                    movimientos
                                                                </span>
                                                                <span className="mt-0.5 block text-[12px] leading-4 text-tinta-2">
                                                                    Sin datos
                                                                    cargados
                                                                </span>
                                                            </>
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
                                                                            i.id,
                                                                            deposito ??
                                                                                porDeposito.find(
                                                                                    (
                                                                                        s,
                                                                                    ) =>
                                                                                        s.insumo_id ===
                                                                                        i.id,
                                                                                )
                                                                                    ?.deposito_id ??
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
                                            );
                                        })}
                                    </Fragment>
                                )
                            );
                        })}
                        {!visibles.length && (
                            <tr>
                                <Td
                                    colSpan={5}
                                    className="text-center text-[13px] text-tinta-2"
                                >
                                    No hay insumos con esa búsqueda.
                                </Td>
                            </tr>
                        )}
                    </tbody>
                </Tabla>
                <Pie
                    izquierda={`Mostrando ${plural(visibles.length, 'insumo', 'insumos')}`}
                    derecha={
                        sinDatos
                            ? `${plural(sinDatos, 'insumo sin datos cargados', 'insumos sin datos cargados')}`
                            : undefined
                    }
                />
            </Tarjeta>
        </>
    );
}
