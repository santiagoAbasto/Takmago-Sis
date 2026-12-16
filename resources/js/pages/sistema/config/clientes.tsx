import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useState } from 'react';
import {
    ACCION_FILA,
    Boton,
    BotonIcono,
    Buscador,
    Campo,
    Confirmar,
    Encabezado,
    Herramientas,
    INPUT,
    Interruptor,
    Pie,
    Tabla,
    Tarjeta,
    Td,
    Th,
    Ventana,
    useAltaDesdeUrl,
} from '@/components/takmago/ui';
import type { Cliente } from '@/lib/takmago';
import {
    COLOR_TIPO_CLIENTE,
    fecha,
    horario,
    iniciales,
    plural,
} from '@/lib/takmago';
import { cn } from '@/lib/utils';
import config from '@/routes/sistema/config';

type Fila = Cliente & {
    activo: boolean;
    /** Lo ven y lo usan todos los sistemas. */
    compartido: boolean;
    ultimo_pedido: string | null;
};

/** Color del recuadro según el tipo de cliente ("Cadena de supermercados" → Supermercado). */
function colorTipo(tipo: string | null) {
    const clave = Object.keys(COLOR_TIPO_CLIENTE).find((k) =>
        tipo?.toLowerCase().includes(k.toLowerCase()),
    );

    return clave ? COLOR_TIPO_CLIENTE[clave] : 'bg-gris text-grafito';
}

function datos(c: Fila) {
    return {
        nombre: c.nombre,
        tipo: c.tipo ?? '',
        direccion: c.direccion ?? '',
        localidad: c.localidad ?? '',
        provincia: c.provincia ?? '',
        horario_desde: c.horario_desde?.slice(0, 5) ?? '',
        horario_hasta: c.horario_hasta?.slice(0, 5) ?? '',
        lat: c.lat,
        lng: c.lng,
        activo: c.activo,
        compartido: c.compartido,
    };
}

function Formulario({
    cliente,
    tipos,
    onCerrar,
}: {
    cliente: Fila | null;
    tipos: string[];
    onCerrar: () => void;
}) {
    const { data, setData, post, put, processing, errors, transform } = useForm(
        cliente
            ? datos(cliente)
            : {
                  nombre: '',
                  tipo: '',
                  direccion: '',
                  localidad: '',
                  provincia: 'Buenos Aires',
                  horario_desde: '',
                  horario_hasta: '',
                  lat: null as number | null,
                  lng: null as number | null,
                  activo: true,
                  compartido: false,
              },
    );
    const [ubicacion, setUbicacion] = useState(
        data.lat !== null && data.lng !== null
            ? `${data.lat}, ${data.lng}`
            : '',
    );
    const coordenadas = ubicacion.match(
        /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/,
    );

    const guardar = () => {
        transform((d) => ({
            ...d,
            lat: coordenadas ? Number(coordenadas[1]) : null,
            lng: coordenadas ? Number(coordenadas[2]) : null,
            horario_desde: d.horario_desde || null,
            horario_hasta: d.horario_hasta || null,
        }));

        if (cliente) {
            put(config.clientes.update.url({ cliente: cliente.id }), {
                preserveScroll: true,
                onSuccess: onCerrar,
            });
        } else {
            post(config.clientes.store.url(), { onSuccess: onCerrar });
        }
    };

    return (
        <Ventana
            abierto
            onCerrar={onCerrar}
            titulo={cliente ? 'Editar cliente' : 'Nuevo cliente'}
            bajada="La dirección y la ubicación se usan en la hoja de ruta."
            onGuardar={guardar}
            guardando={processing}
            guardar={cliente ? 'Guardar cambios' : 'Crear cliente'}
            ancho="max-w-[600px]"
        >
            <div className="grid grid-cols-2 gap-4">
                <Campo label="Nombre" error={errors.nombre}>
                    <input
                        value={data.nombre}
                        onChange={(e) => setData('nombre', e.target.value)}
                        className={INPUT}
                        autoFocus
                    />
                </Campo>
                <Campo label="Tipo" error={errors.tipo}>
                    <input
                        list="tipos-cliente"
                        value={data.tipo}
                        onChange={(e) => setData('tipo', e.target.value)}
                        placeholder="Cadena de supermercados"
                        className={INPUT}
                    />
                    <datalist id="tipos-cliente">
                        {tipos.map((t) => (
                            <option key={t} value={t} />
                        ))}
                    </datalist>
                </Campo>
            </div>
            <Campo label="Dirección" error={errors.direccion}>
                <input
                    value={data.direccion}
                    onChange={(e) => setData('direccion', e.target.value)}
                    placeholder="Av. Vergara 2150"
                    className={INPUT}
                />
            </Campo>
            <div className="grid grid-cols-2 gap-4">
                <Campo label="Localidad" error={errors.localidad}>
                    <input
                        value={data.localidad}
                        onChange={(e) => setData('localidad', e.target.value)}
                        className={INPUT}
                    />
                </Campo>
                <Campo label="Provincia" error={errors.provincia}>
                    <input
                        value={data.provincia}
                        onChange={(e) => setData('provincia', e.target.value)}
                        className={INPUT}
                    />
                </Campo>
            </div>
            <div className="grid grid-cols-2 gap-4">
                <Campo label="Atiende desde" error={errors.horario_desde}>
                    <input
                        type="time"
                        value={data.horario_desde}
                        onChange={(e) =>
                            setData('horario_desde', e.target.value)
                        }
                        className={INPUT}
                    />
                </Campo>
                <Campo label="Hasta" error={errors.horario_hasta}>
                    <input
                        type="time"
                        value={data.horario_hasta}
                        onChange={(e) =>
                            setData('horario_hasta', e.target.value)
                        }
                        className={INPUT}
                    />
                </Campo>
            </div>
            <Campo
                label="Ubicación en el mapa (opcional)"
                error={
                    errors.lat ??
                    errors.lng ??
                    (ubicacion && !coordenadas
                        ? 'Pegá las coordenadas así: -34.6037, -58.3816'
                        : undefined)
                }
            >
                <input
                    value={ubicacion}
                    onChange={(e) => setUbicacion(e.target.value)}
                    placeholder="-34.6037, -58.3816"
                    className={INPUT}
                />
                <span className="mt-1.5 block text-[12px] leading-4 text-tinta-2">
                    En Google Maps, hacé clic derecho sobre el local y tocá los
                    números que aparecen arriba del menú: se copian y los pegás
                    acá.
                </span>
            </Campo>
            {/* No va en Campo: es un <label> y cualquier clic en él movería el interruptor. */}
            <div>
                <span className="mb-2 block text-[14px] leading-[19px] font-medium text-tinta">
                    Sistemas
                </span>
                <Interruptor
                    activo={data.compartido}
                    onChange={(v) => setData('compartido', v)}
                    label="Compartido con los otros sistemas"
                />
                <span className="mt-1.5 block text-[12px] leading-4 text-tinta-2">
                    Encendido, el cliente se ve y recibe pedidos en Avícola y en
                    Recyclamen. Apagado, solo en este sistema.
                </span>
                {errors.compartido && (
                    <span className="mt-1 block text-[12px] text-red-700">
                        {errors.compartido}
                    </span>
                )}
            </div>
        </Ventana>
    );
}

export default function Clientes({ clientes }: { clientes: Fila[] }) {
    const { auth } = usePage().props;
    const editable = auth.user.permisos.clientes === 'editar';
    const [q, setQ] = useState('');
    const [form, setForm] = useState<Fila | 'nuevo' | null>(null);
    const [borrar, setBorrar] = useState<Fila | null>(null);
    useAltaDesdeUrl(editable, () => setForm('nuevo'));
    const tipos = [
        ...new Set(clientes.map((c) => c.tipo).filter((t): t is string => !!t)),
    ];
    const lista = clientes.filter(
        (c) =>
            !q ||
            `${c.nombre} ${c.tipo ?? ''} ${c.direccion ?? ''} ${c.localidad ?? ''}`
                .toLowerCase()
                .includes(q.toLowerCase()),
    );

    return (
        <>
            <Head title="Clientes" />
            <Encabezado
                migas={[
                    { label: 'Configuración', href: config.index.url() },
                    { label: 'Clientes' },
                ]}
                volver={config.index.url()}
                titulo="Clientes"
                bajada={`${plural(clientes.length, 'cliente', 'clientes')} · ${plural(tipos.length, 'tipo', 'tipos')}`}
                acciones={
                    editable && (
                        <Boton icono="plus" onClick={() => setForm('nuevo')}>
                            Nuevo cliente
                        </Boton>
                    )
                }
            />

            <Tarjeta className="mt-6">
                <Herramientas>
                    <Buscador
                        className="sm:w-[544px]"
                        valor={q}
                        onBuscar={setQ}
                        placeholder="Buscar cliente..."
                    />
                </Herramientas>
                <Tabla>
                    <thead>
                        <tr>
                            <Th className="w-[19.67%]">Cliente</Th>
                            <Th className="w-[15.49%]">Dirección</Th>
                            <Th className="w-[10.13%]">Localidad</Th>
                            <Th className="w-[10.13%]">Provincia</Th>
                            <Th className="w-[10.73%]">Horario de atención</Th>
                            <Th className="w-[12.51%]">Último pedido</Th>
                            <Th className="w-[11.92%]">Estado</Th>
                            <Th />
                        </tr>
                    </thead>
                    <tbody>
                        {lista.map((c) => (
                            <tr
                                key={c.id}
                                className={cn(
                                    'h-[68px]',
                                    !c.activo && '[&>td>*]:opacity-50',
                                )}
                            >
                                <Td>
                                    <span className="flex items-center gap-3">
                                        <span
                                            className={cn(
                                                'inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-[13px] leading-[17px] font-bold',
                                                colorTipo(c.tipo),
                                            )}
                                        >
                                            {iniciales(c.nombre)}
                                        </span>
                                        <span className="min-w-0">
                                            <span className="block truncate font-semibold">
                                                {c.nombre}
                                                {c.compartido && (
                                                    <span className="ml-2 text-[12px] font-normal text-tinta-2">
                                                        · Compartido
                                                    </span>
                                                )}
                                            </span>
                                            <span className="mt-0.5 block max-w-[170px] truncate text-[12px] leading-4 text-tinta-2">
                                                {c.tipo}
                                            </span>
                                        </span>
                                    </span>
                                </Td>
                                <Td className="text-grafito">
                                    {c.direccion ?? '—'}
                                </Td>
                                <Td className="text-grafito">
                                    {c.localidad ?? '—'}
                                </Td>
                                <Td className="text-grafito">
                                    {c.provincia ?? '—'}
                                </Td>
                                <Td className="whitespace-nowrap text-grafito">
                                    {horario(c.horario_desde, c.horario_hasta)}
                                </Td>
                                <Td className="font-medium">
                                    {c.ultimo_pedido ? (
                                        fecha(c.ultimo_pedido)
                                    ) : (
                                        <span className="font-normal text-tinta-3">
                                            Sin pedidos
                                        </span>
                                    )}
                                </Td>
                                <Td>
                                    <Interruptor
                                        activo={c.activo}
                                        disabled={!editable}
                                        onChange={(activo) =>
                                            router.put(
                                                config.clientes.update.url({
                                                    cliente: c.id,
                                                }),
                                                {
                                                    ...datos(c),
                                                    activo,
                                                    horario_desde:
                                                        datos(c)
                                                            .horario_desde ||
                                                        null,
                                                    horario_hasta:
                                                        datos(c)
                                                            .horario_hasta ||
                                                        null,
                                                },
                                                { preserveScroll: true },
                                            )
                                        }
                                    />
                                </Td>
                                <Td className="pr-5 text-right whitespace-nowrap">
                                    {editable && (
                                        <span className="inline-flex items-center gap-4">
                                            <BotonIcono
                                                icono="editar"
                                                label={`Editar ${c.nombre}`}
                                                onClick={() => setForm(c)}
                                                className={ACCION_FILA}
                                            />
                                            <BotonIcono
                                                icono="papelera"
                                                label={`Eliminar ${c.nombre}`}
                                                onClick={() => setBorrar(c)}
                                                className={ACCION_FILA}
                                            />
                                        </span>
                                    )}
                                </Td>
                            </tr>
                        ))}
                        {!lista.length && (
                            <tr>
                                <Td
                                    colSpan={8}
                                    className="text-center text-[13px] text-tinta-2"
                                >
                                    No hay clientes con esa búsqueda.
                                </Td>
                            </tr>
                        )}
                    </tbody>
                </Tabla>
                <Pie
                    izquierda={`Mostrando ${plural(lista.length, 'cliente', 'clientes')}`}
                />
            </Tarjeta>

            {form && (
                <Formulario
                    cliente={form === 'nuevo' ? null : form}
                    tipos={tipos}
                    onCerrar={() => setForm(null)}
                />
            )}
            {borrar && (
                <Confirmar
                    abierto
                    onCerrar={() => setBorrar(null)}
                    titulo={`¿Eliminar a ${borrar.nombre}?`}
                    texto="Si ya tiene pedidos, queda dado de baja para conservar el historial."
                    accion={config.clientes.destroy({ cliente: borrar.id })}
                />
            )}
        </>
    );
}
