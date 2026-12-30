import { Head, useForm, usePage } from '@inertiajs/react';
import { useState } from 'react';
import { Icono } from '@/components/takmago/icono';
import {
    Badge,
    Boton,
    BotonIcono,
    Buscador,
    Campo,
    Chip,
    Confirmar,
    Encabezado,
    Herramientas,
    INPUT,
    Lista,
    Pie,
    Paginacion,
    SelectFiltro,
    Solapas,
    Tabla,
    Tarjeta,
    Td,
    Th,
    Ventana,
    opcionesDeposito,
    useFiltros,
} from '@/components/takmago/ui';
import {
    cantidad,
    juntar,
    partir,
    sumar,
    unir,
    useSistema,
} from '@/lib/sistema';
import type { Deposito, Paginado, Producto, Turno } from '@/lib/takmago';
import {
    COLOR_TURNO,
    TURNOS,
    desglose,
    etiquetaProducto,
    fecha,
    fmt,
    hora,
    palletsYCajones,
    resumen,
} from '@/lib/takmago';
import { cn } from '@/lib/utils';
import produccion from '@/routes/sistema/produccion';

type Registro = {
    id: number;
    producto_id: number;
    deposito_id: number;
    turno: Turno;
    cajones: number;
    armado_por: string | null;
    /** Cuántas etiquetas tiene: una por pallet completo. */
    etiquetas: number;
    /** Cómo se lee el día en la etiqueta: número de día del año. */
    codigo_dia: string;
    created_at: string;
    user: { id: number; name: string } | null;
    deposito: { id: number; nombre: string };
};

type Props = {
    filtros: {
        q?: string;
        dias: string;
        turno?: string;
        producto?: string;
        deposito?: string;
    };
    registros: Paginado<Registro>;
    totales: { producto_id: number; cajones: number }[];
    productos: Producto[];
    depositos: Deposito[];
};

const DIAS: Record<string, string> = {
    '1': 'Hoy',
    '7': 'Últimos 7 días',
    '30': 'Últimos 30 días',
    todos: 'Todas',
};
const NUM = 'text-right tabular-nums';

function Editar({
    registro,
    productos,
    depositos,
    onCerrar,
}: {
    registro: Registro;
    productos: Producto[];
    depositos: Deposito[];
    onCerrar: () => void;
}) {
    const sistema = useSistema();
    const porUnidad = sistema.unidades.cuenta === 'unidad';
    // Recyclamen se corrige como se carga, en pallets y paquetes; Avícola, en el total de cajones.
    const partes = partir(
        sistema,
        registro.cajones,
        productos.find((p) => p.id === registro.producto_id),
    );
    const { data, setData, put, processing, errors } = useForm({
        producto_id: registro.producto_id,
        deposito_id: registro.deposito_id,
        turno: registro.turno,
        armado_por: registro.armado_por ?? '',
        pallets: porUnidad ? partes.pallets : 0,
        cajones: porUnidad ? partes.bultos : registro.cajones,
        // Solo las tienen los registros de cuando se cargaban unidades sueltas: se conservan o se bajan.
        unidades: partes.unidades,
    });
    const total = juntar(
        sistema,
        {
            pallets: data.pallets,
            bultos: data.cajones,
            unidades: data.unidades,
        },
        productos.find((p) => p.id === data.producto_id),
    );
    const campo = (
        clave: 'pallets' | 'cajones' | 'unidades',
        label: string,
    ) => (
        <Campo label={label} error={errors[clave]}>
            <input
                type="number"
                min={0}
                value={data[clave]}
                onChange={(e) =>
                    setData(clave, Math.max(0, Number(e.target.value)))
                }
                className={INPUT}
            />
        </Campo>
    );

    return (
        <Ventana
            abierto
            onCerrar={onCerrar}
            titulo="Editar registro"
            bajada={`Cargado por ${registro.user?.name ?? '—'} el ${fecha(registro.created_at)} a las ${hora(registro.created_at)} hs.`}
            guardando={processing}
            onGuardar={() =>
                put(produccion.update.url({ movimiento: registro.id }), {
                    preserveScroll: true,
                    onSuccess: onCerrar,
                })
            }
        >
            <Campo label="Producto" error={errors.producto_id}>
                <Lista
                    value={data.producto_id}
                    onChange={(e) =>
                        setData('producto_id', Number(e.target.value))
                    }
                >
                    {productos.map((p) => (
                        <option key={p.id} value={p.id}>
                            {p.codigo} · {p.nombre}
                        </option>
                    ))}
                </Lista>
            </Campo>
            <div
                className={
                    sistema.multiDeposito ? 'grid grid-cols-2 gap-4' : undefined
                }
            >
                {sistema.multiDeposito && (
                    <Campo label="Depósito" error={errors.deposito_id}>
                        <Lista
                            value={data.deposito_id}
                            onChange={(e) =>
                                setData('deposito_id', Number(e.target.value))
                            }
                        >
                            {depositos.map((d) => (
                                <option key={d.id} value={d.id}>
                                    {d.nombre}
                                </option>
                            ))}
                        </Lista>
                    </Campo>
                )}
                <Campo label="Turno" error={errors.turno}>
                    <Lista
                        value={data.turno}
                        onChange={(e) =>
                            setData('turno', e.target.value as Turno)
                        }
                    >
                        {Object.entries(sistema.turnos).map(([v, l]) => (
                            <option key={v} value={v}>
                                {l}
                            </option>
                        ))}
                    </Lista>
                </Campo>
            </div>
            <Campo label="Quién armó el pallet" error={errors.armado_por}>
                <input
                    value={data.armado_por}
                    maxLength={60}
                    onChange={(e) => setData('armado_por', e.target.value)}
                    className={INPUT}
                />
            </Campo>
            {porUnidad ? (
                <div>
                    <div
                        className={cn(
                            'grid gap-4',
                            partes.unidades ? 'grid-cols-3' : 'grid-cols-2',
                        )}
                    >
                        {campo('pallets', 'Pallets')}
                        {campo('cajones', 'Paquetes')}
                        {partes.unidades > 0 &&
                            campo('unidades', 'Unidades sueltas')}
                    </div>
                    <p className="mt-2 text-[13px] leading-[17px] text-tinta-2">
                        Total: {cantidad(sistema, 'unidad', total)}
                    </p>
                </div>
            ) : (
                campo('cajones', 'Total de cajones')
            )}
        </Ventana>
    );
}

export default function ProduccionIndex({
    filtros,
    registros,
    totales,
    productos,
    depositos,
}: Props) {
    const { auth } = usePage().props;
    const sistema = useSistema();
    // Recyclamen: sin columna de depósito; pallets, paquetes y unidades sueltas, y el total en unidades.
    const porUnidad = sistema.unidades.cuenta === 'unidad';
    const editable = auth.user.permisos.produccion === 'editar';
    const filtrar = useFiltros(produccion.index.url(), filtros);
    const [editando, setEditando] = useState<Registro | null>(null);
    const [borrar, setBorrar] = useState<Registro | null>(null);
    const porId = new Map(productos.map((p) => [p.id, p]));
    const total = resumen(totales, productos);

    return (
        <>
            <Head title="Historial de producción" />
            <Encabezado
                titulo="Producto terminado"
                bajada="Registrá la producción de cada turno o consultá el historial de registros."
                acciones={
                    <Boton
                        variante="secundario"
                        icono="descargar"
                        href={produccion.export.url({}, { query: filtros })}
                        descarga
                    >
                        Exportar
                    </Boton>
                }
            />
            <Solapas
                items={[
                    {
                        label: 'Registro de producción',
                        href: produccion.create.url(),
                        activa: false,
                    },
                    {
                        label: 'Historial',
                        total: registros.total,
                        href: produccion.index.url(),
                        activa: true,
                    },
                ]}
            />

            <Tarjeta className="mt-6">
                <Herramientas>
                    <Buscador
                        valor={filtros.q ?? ''}
                        onBuscar={(q) => filtrar({ q })}
                        placeholder={
                            porUnidad
                                ? 'Buscar por producto...'
                                : 'Buscar por operario o producto...'
                        }
                    />
                    <SelectFiltro
                        etiqueta="Fecha"
                        valor={filtros.dias}
                        opciones={Object.entries(DIAS).map(
                            ([valor, label]) => ({ valor, label }),
                        )}
                        onChange={(dias) => filtrar({ dias })}
                        className="sm:w-[220px]"
                    />
                    <SelectFiltro
                        etiqueta="Turno"
                        valor={filtros.turno ?? ''}
                        opciones={[
                            { valor: '', label: 'Todos' },
                            ...Object.entries(sistema.turnos).map(
                                ([valor, label]) => ({
                                    valor,
                                    label,
                                }),
                            ),
                        ]}
                        onChange={(turno) => filtrar({ turno })}
                        className="sm:w-[220px]"
                    />
                    <SelectFiltro
                        etiqueta="Producto"
                        valor={filtros.producto ?? ''}
                        opciones={[
                            { valor: '', label: 'Todos' },
                            ...productos.map((p) => ({
                                valor: String(p.id),
                                label: p.nombre,
                            })),
                        ]}
                        onChange={(producto) => filtrar({ producto })}
                        className="sm:w-[220px]"
                    />
                    {sistema.multiDeposito && (
                        <SelectFiltro
                            etiqueta="Depósito"
                            valor={filtros.deposito ?? ''}
                            opciones={opcionesDeposito(depositos)}
                            onChange={(deposito) => filtrar({ deposito })}
                            className="sm:w-[220px]"
                        />
                    )}
                </Herramientas>
                <Tabla>
                    <thead>
                        {porUnidad ? (
                            <tr>
                                <Th className="w-[13.1%]">Fecha</Th>
                                <Th className="w-[11.95%]">Turno</Th>
                                <Th className="w-[22.75%]">Producto</Th>
                                <Th className={`w-[11.6%] ${NUM}`}>Pallets</Th>
                                <Th className={`w-[11.6%] ${NUM}`}>
                                    {sistema.unidades.bulto[1]}
                                </Th>
                                <Th className={`w-[11.6%] ${NUM}`}>
                                    {sistema.unidades.unidad[1]}
                                </Th>
                                <Th className={`w-[11.6%] ${NUM}`}>
                                    Total ({sistema.unidades.unidad[1]})
                                </Th>
                                <Th />
                            </tr>
                        ) : (
                            <tr>
                                <Th className="w-[13.11%]">Fecha</Th>
                                <Th className="w-[13.11%]">Depósito</Th>
                                <Th className="w-[11.92%]">Turno</Th>
                                <Th className="w-[22.65%]">Producto</Th>
                                <Th className={`w-[10.73%] ${NUM}`}>Pallets</Th>
                                <Th className={`w-[10.73%] ${NUM}`}>Cajones</Th>
                                <Th className={`w-[11.92%] ${NUM}`}>
                                    Total cajones
                                </Th>
                                <Th />
                            </tr>
                        )}
                    </thead>
                    <tbody>
                        {registros.data.map((r) => {
                            const p = porId.get(r.producto_id);
                            const d = desglose(
                                r.cajones,
                                p?.cajones_por_pallet ?? null,
                            );
                            const partes = partir(sistema, r.cajones, p);

                            return (
                                <tr key={r.id}>
                                    <Td>
                                        <span className="block font-medium">
                                            {fecha(r.created_at)}
                                        </span>
                                        <span className="mt-0.5 block text-[12px] leading-4 text-tinta-2">
                                            {hora(r.created_at)} hs
                                            {` · día ${r.codigo_dia}`}
                                        </span>
                                    </Td>
                                    {!porUnidad && (
                                        <Td>
                                            <span className="flex items-center gap-2 leading-[normal] font-medium text-grafito">
                                                <Icono
                                                    nombre="deposito"
                                                    size={16}
                                                    className="text-tinta-2"
                                                />
                                                {r.deposito.nombre}
                                            </span>
                                        </Td>
                                    )}
                                    <Td>
                                        <Badge className={COLOR_TURNO[r.turno]}>
                                            {sistema.turnos[r.turno] ??
                                                TURNOS[r.turno]}
                                        </Badge>
                                    </Td>
                                    <Td>
                                        <span className="flex items-center gap-3">
                                            {p && (
                                                <Chip
                                                    codigo={etiquetaProducto(p)}
                                                    categoria={p.categoria}
                                                />
                                            )}
                                            <span className="min-w-0">
                                                <span className="block truncate font-semibold">
                                                    {p?.nombre}
                                                </span>
                                                <span className="mt-0.5 block truncate text-[12px] leading-4 text-tinta-2">
                                                    {p?.descripcion ??
                                                        r.user?.name}
                                                </span>
                                            </span>
                                        </span>
                                    </Td>
                                    {porUnidad ? (
                                        <>
                                            <Td
                                                className={`${NUM} font-semibold`}
                                            >
                                                {fmt(partes.pallets)}
                                            </Td>
                                            <Td
                                                className={`${NUM} font-semibold`}
                                            >
                                                {fmt(partes.bultos)}
                                            </Td>
                                            <Td
                                                className={`${NUM} font-semibold`}
                                            >
                                                {fmt(partes.unidades)}
                                            </Td>
                                        </>
                                    ) : (
                                        <>
                                            <Td
                                                className={`${NUM} font-semibold`}
                                            >
                                                {fmt(d.pallets)}
                                            </Td>
                                            <Td
                                                className={`${NUM} font-semibold`}
                                            >
                                                {fmt(d.cajones)}
                                            </Td>
                                        </>
                                    )}
                                    <Td className={`${NUM} font-bold`}>
                                        {fmt(r.cajones)}
                                    </Td>
                                    <Td className="pr-5 text-right whitespace-nowrap">
                                        <span className="inline-flex items-center gap-4">
                                            {r.etiquetas > 0 && (
                                                <BotonIcono
                                                    icono="imprimir"
                                                    label="Imprimir etiquetas"
                                                    onClick={() =>
                                                        window.open(
                                                            produccion.etiquetas.url(
                                                                {
                                                                    movimiento:
                                                                        r.id,
                                                                },
                                                            ),
                                                            '_blank',
                                                        )
                                                    }
                                                    className={ACCION}
                                                />
                                            )}
                                            {editable && (
                                                <>
                                                    <BotonIcono
                                                        icono="editar"
                                                        label="Editar registro"
                                                        onClick={() =>
                                                            setEditando(r)
                                                        }
                                                        className={ACCION}
                                                    />
                                                    <BotonIcono
                                                        icono="papelera"
                                                        label="Eliminar registro"
                                                        onClick={() =>
                                                            setBorrar(r)
                                                        }
                                                        className={ACCION}
                                                    />
                                                </>
                                            )}
                                        </span>
                                    </Td>
                                </tr>
                            );
                        })}
                        {!registros.data.length && (
                            <tr>
                                <Td
                                    colSpan={8}
                                    className="text-center text-[13px] text-tinta-2"
                                >
                                    No hay registros con estos filtros.
                                </Td>
                            </tr>
                        )}
                    </tbody>
                </Tabla>
                <Pie
                    izquierda={
                        <>
                            Mostrando {fmt(registros.data.length)} de{' '}
                            {fmt(registros.total)} registros ·{' '}
                            {DIAS[filtros.dias]?.toLowerCase()}
                            <Paginacion pagina={registros} />
                        </>
                    }
                    derecha={
                        porUnidad
                            ? `Total: ${unir(sistema, sumar(sistema, totales, productos, { pallets: true }))} (${fmt(total.total)} ${sistema.unidades.unidad[1]})`
                            : `Total: ${palletsYCajones(total)} (${fmt(total.total)} cajones)`
                    }
                />
            </Tarjeta>

            {editando && (
                <Editar
                    registro={editando}
                    productos={productos}
                    depositos={depositos}
                    onCerrar={() => setEditando(null)}
                />
            )}
            {borrar && (
                <Confirmar
                    abierto
                    onCerrar={() => setBorrar(null)}
                    titulo="¿Eliminar el registro?"
                    texto={`Se descuentan ${
                        porUnidad
                            ? unir(
                                  sistema,
                                  partir(
                                      sistema,
                                      borrar.cajones,
                                      porId.get(borrar.producto_id),
                                  ),
                              )
                            : `${fmt(borrar.cajones)} cajones`
                    } de ${porId.get(borrar.producto_id)?.nombre} del stock de ${borrar.deposito.nombre}.`}
                    accion={produccion.destroy({ movimiento: borrar.id })}
                />
            )}
        </>
    );
}

const ACCION =
    'inline-flex size-auto cursor-pointer items-center justify-center rounded p-0 text-tinta-2 hover:bg-transparent hover:text-tinta';
