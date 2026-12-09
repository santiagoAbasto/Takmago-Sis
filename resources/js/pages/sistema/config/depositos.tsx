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
    Lista,
    Pie,
    Tabla,
    Tarjeta,
    Td,
    Th,
    Ventana,
    useAltaDesdeUrl,
} from '@/components/takmago/ui';
import { iniciales, plural } from '@/lib/takmago';
import { cn } from '@/lib/utils';
import config from '@/routes/sistema/config';

type Deposito = {
    id: number;
    nombre: string;
    tipo: string;
    direccion: string | null;
    localidad: string | null;
    lat: number | null;
    lng: number | null;
    activo: boolean;
};
type Props = { depositos: Deposito[]; tipos: Record<string, string> };

function datos(d: Deposito) {
    return {
        nombre: d.nombre,
        tipo: d.tipo,
        direccion: d.direccion ?? '',
        localidad: d.localidad ?? '',
        lat: d.lat,
        lng: d.lng,
        activo: d.activo,
    };
}

function Formulario({
    deposito,
    tipos,
    onCerrar,
}: {
    deposito: Deposito | null;
    tipos: Props['tipos'];
    onCerrar: () => void;
}) {
    const { data, setData, post, put, processing, errors, transform } = useForm(
        deposito
            ? datos(deposito)
            : {
                  nombre: '',
                  tipo: 'productivo',
                  direccion: '',
                  localidad: '',
                  lat: null as number | null,
                  lng: null as number | null,
                  activo: true,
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
        }));

        if (deposito) {
            put(config.depositos.update.url({ deposito: deposito.id }), {
                preserveScroll: true,
                onSuccess: onCerrar,
            });
        } else {
            post(config.depositos.store.url(), { onSuccess: onCerrar });
        }
    };

    return (
        <Ventana
            abierto
            onCerrar={onCerrar}
            titulo={deposito ? 'Editar depósito' : 'Nuevo depósito'}
            bajada="Los productivos registran producción; todos guardan stock."
            onGuardar={guardar}
            guardando={processing}
            guardar={deposito ? 'Guardar cambios' : 'Crear depósito'}
        >
            <Campo label="Nombre" error={errors.nombre}>
                <input
                    value={data.nombre}
                    onChange={(e) => setData('nombre', e.target.value)}
                    className={INPUT}
                    autoFocus
                />
            </Campo>
            <Campo label="Tipo" error={errors.tipo}>
                <Lista
                    value={data.tipo}
                    onChange={(e) => setData('tipo', e.target.value)}
                >
                    {Object.entries(tipos).map(([v, l]) => (
                        <option key={v} value={v}>
                            {l}
                        </option>
                    ))}
                </Lista>
            </Campo>
            <div className="grid grid-cols-2 gap-4">
                <Campo label="Dirección" error={errors.direccion}>
                    <input
                        value={data.direccion}
                        onChange={(e) => setData('direccion', e.target.value)}
                        className={INPUT}
                    />
                </Campo>
                <Campo label="Localidad" error={errors.localidad}>
                    <input
                        value={data.localidad}
                        onChange={(e) => setData('localidad', e.target.value)}
                        className={INPUT}
                    />
                </Campo>
            </div>
            <Campo
                label="Ubicación en el mapa"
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
                    Es la salida y el regreso de la hoja de ruta. En Google
                    Maps, hacé clic derecho sobre el depósito y tocá los números
                    de arriba del menú para copiarlos.
                </span>
            </Campo>
        </Ventana>
    );
}

export default function Depositos({ depositos, tipos }: Props) {
    const { auth } = usePage().props;
    const editable = auth.user.permisos.depositos === 'editar';
    const [q, setQ] = useState('');
    const [form, setForm] = useState<Deposito | 'nuevo' | null>(null);
    const [borrar, setBorrar] = useState<Deposito | null>(null);
    useAltaDesdeUrl(editable, () => setForm('nuevo'));
    const lista = depositos.filter(
        (d) =>
            !q ||
            `${d.nombre} ${d.localidad ?? ''}`
                .toLowerCase()
                .includes(q.toLowerCase()),
    );

    return (
        <>
            <Head title="Depósitos" />
            <Encabezado
                migas={[
                    { label: 'Configuración', href: config.index.url() },
                    { label: 'Depósitos' },
                ]}
                volver={config.index.url()}
                titulo="Depósitos"
                bajada={plural(depositos.length, 'depósito', 'depósitos')}
                acciones={
                    editable && (
                        <Boton icono="plus" onClick={() => setForm('nuevo')}>
                            Nuevo depósito
                        </Boton>
                    )
                }
            />

            <Tarjeta className="mt-6">
                <Herramientas>
                    <Buscador
                        valor={q}
                        onBuscar={setQ}
                        placeholder="Buscar depósito..."
                    />
                </Herramientas>
                <Tabla>
                    <thead>
                        <tr>
                            <Th>Depósito</Th>
                            <Th>Producción</Th>
                            <Th>Tipo</Th>
                            <Th>Dirección</Th>
                            <Th>Ubicación</Th>
                            <Th className="w-[11.92%]">Estado</Th>
                            <Th className="w-[9.42%]" />
                        </tr>
                    </thead>
                    <tbody>
                        {lista.map((d) => (
                            <tr
                                key={d.id}
                                className={cn(
                                    'h-[68px]',
                                    !d.activo && '[&>td>*]:opacity-50',
                                )}
                            >
                                <Td>
                                    <span className="flex items-center gap-3">
                                        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-gris text-[13px] leading-[17px] font-bold text-grafito">
                                            {iniciales(d.nombre)}
                                        </span>
                                        <span className="font-semibold">
                                            {d.nombre}
                                        </span>
                                    </span>
                                </Td>
                                <Td className="text-grafito">
                                    {d.tipo === 'productivo' ? 'Sí' : 'No'}
                                </Td>
                                <Td className="text-grafito">
                                    {tipos[d.tipo] ?? d.tipo}
                                </Td>
                                <Td className="text-grafito">
                                    {[d.direccion, d.localidad]
                                        .filter(Boolean)
                                        .join(', ') || '—'}
                                </Td>
                                <Td>
                                    {d.lat !== null ? (
                                        <span className="text-verde">
                                            Cargada
                                        </span>
                                    ) : (
                                        <span className="text-amber-700">
                                            Falta cargar
                                        </span>
                                    )}
                                </Td>
                                <Td>
                                    <Interruptor
                                        activo={d.activo}
                                        disabled={!editable}
                                        onChange={(activo) =>
                                            router.put(
                                                config.depositos.update.url({
                                                    deposito: d.id,
                                                }),
                                                { ...datos(d), activo },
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
                                                label={`Editar ${d.nombre}`}
                                                onClick={() => setForm(d)}
                                                className={ACCION_FILA}
                                            />
                                            <BotonIcono
                                                icono="papelera"
                                                label={`Eliminar ${d.nombre}`}
                                                onClick={() => setBorrar(d)}
                                                className={ACCION_FILA}
                                            />
                                        </span>
                                    )}
                                </Td>
                            </tr>
                        ))}
                    </tbody>
                </Tabla>
                <Pie
                    izquierda={`Mostrando ${plural(lista.length, 'depósito', 'depósitos')}`}
                />
            </Tarjeta>

            {form && (
                <Formulario
                    deposito={form === 'nuevo' ? null : form}
                    tipos={tipos}
                    onCerrar={() => setForm(null)}
                />
            )}
            {borrar && (
                <Confirmar
                    abierto
                    onCerrar={() => setBorrar(null)}
                    titulo={`¿Eliminar ${borrar.nombre}?`}
                    texto="Si ya tiene stock o movimientos, queda dado de baja para conservar el historial."
                    accion={config.depositos.destroy({ deposito: borrar.id })}
                />
            )}
        </>
    );
}
