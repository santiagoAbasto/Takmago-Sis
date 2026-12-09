import { Head, router, usePage } from '@inertiajs/react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useState } from 'react';
import {
    MapContainer,
    Marker,
    Polyline,
    TileLayer,
    Tooltip,
    useMap,
    ZoomControl,
} from 'react-leaflet';
import { Icono } from '@/components/takmago/icono';
import { Boton, Encabezado, Tarjeta } from '@/components/takmago/ui';
import type { Cantidad, Cliente, Opcion, Producto } from '@/lib/avicola';
import {
    COLOR_ESTADO,
    fecha,
    horario,
    numeroPedido,
    palletsYCajones,
    plural,
    resumen,
} from '@/lib/avicola';
import { cn } from '@/lib/utils';
import hojaRuta from '@/routes/avicola/hoja-ruta';

type Punto = { lat: number | null; lng: number | null };
type Pedido = {
    id: number;
    estado: string;
    cliente: Cliente;
    items: Cantidad[];
};
type Hoja = {
    id: number;
    fecha: string;
    estado: 'armada' | 'despachada';
    chofer_id: number | null;
    camion: string | null;
    created_at: string;
    deposito: Punto & {
        nombre: string;
        direccion: string | null;
        localidad: string | null;
    };
    creador: { name: string } | null;
    pedidos: Pedido[];
};

type Props = {
    hoja: Hoja;
    productos: Producto[];
    choferes: Opcion[];
    camiones: string[];
};

const ESTADOS: Record<string, string> = {
    para_despachar: 'Para despachar',
    en_camino: 'En camino',
    entregado: 'Entregado',
};

/** Distancia en km entre dos puntos (en línea recta). */
function km(a: Punto, b: Punto) {
    if (a.lat === null || a.lng === null || b.lat === null || b.lng === null) {
        return 0;
    }

    const rad = Math.PI / 180;
    const h =
        Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
        Math.cos(a.lat * rad) *
            Math.cos(b.lat * rad) *
            Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;

    return 12742 * Math.asin(Math.sqrt(h));
}

// shortcut: estimación sin motor de ruteo (línea recta × 1,3 por las calles, 50 km/h, 15 min por parada); usar Google Directions si hace falta exactitud.
function estimar(puntos: Punto[], paradas: number) {
    const total =
        puntos.slice(1).reduce((acc, p, i) => acc + km(puntos[i], p), 0) * 1.3;
    const minutos = Math.round((total / 50) * 60 + paradas * 15);

    return {
        km: Math.round(total),
        tiempo: `${Math.floor(minutos / 60)} h ${minutos % 60} min`,
    };
}

const tieneCoord = <T extends Punto>(
    p: T,
): p is T & { lat: number; lng: number } => p.lat !== null && p.lng !== null;

const icono = (texto: string, deposito = false) =>
    L.divIcon({
        className: '',
        html: `<span class="takmago-marcador${deposito ? ' takmago-marcador--deposito' : ''}">${texto}</span>`,
        iconSize: [38, 38],
        iconAnchor: [19, 19],
    });

function Encuadre({ puntos }: { puntos: [number, number][] }) {
    const mapa = useMap();

    useEffect(() => {
        if (puntos.length) {
            mapa.fitBounds(L.latLngBounds(puntos), { padding: [60, 60] });
        }
    }, [mapa, JSON.stringify(puntos)]); // eslint-disable-line react-hooks/exhaustive-deps

    return null;
}

function Mapa({ hoja, productos }: { hoja: Hoja; productos: Producto[] }) {
    const deposito = hoja.deposito;
    const paradas = hoja.pedidos.filter((p) => tieneCoord(p.cliente));
    const ida: [number, number][] = [deposito, ...paradas.map((p) => p.cliente)]
        .filter(tieneCoord)
        .map((p) => [p.lat, p.lng]);
    const vuelta: [number, number][] =
        ida.length > 1 && tieneCoord(deposito)
            ? [ida[ida.length - 1], [deposito.lat, deposito.lng]]
            : [];

    return (
        <div className="relative h-[760px]">
            <MapContainer
                center={[-34.6, -58.9]}
                zoom={9}
                scrollWheelZoom={false}
                zoomControl={false}
                className="size-full"
            >
                <ZoomControl position="topright" />
                <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                    url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                    className="takmago-mosaico"
                />
                <Encuadre puntos={ida} />
                {ida.length > 1 && (
                    <Polyline
                        positions={ida}
                        pathOptions={{ color: '#2E8540', weight: 4 }}
                    />
                )}
                {vuelta.length > 0 && (
                    <Polyline
                        positions={vuelta}
                        pathOptions={{
                            color: '#9CA0A6',
                            weight: 2.5,
                            dashArray: '6 6',
                        }}
                    />
                )}
                {tieneCoord(deposito) && (
                    <Marker
                        position={[deposito.lat, deposito.lng]}
                        icon={icono('D', true)}
                    >
                        <Tooltip
                            permanent
                            direction="right"
                            offset={[18, 14]}
                            className="takmago-etiqueta"
                        >
                            <b>{deposito.nombre}</b>
                            <span>Salida y regreso</span>
                        </Tooltip>
                    </Marker>
                )}
                {hoja.pedidos.map((p, i) =>
                    tieneCoord(p.cliente) ? (
                        <Marker
                            key={p.id}
                            position={[p.cliente.lat, p.cliente.lng]}
                            icon={icono(String(i + 1))}
                        >
                            <Tooltip
                                permanent
                                direction="right"
                                offset={[18, 14]}
                                className="takmago-etiqueta"
                            >
                                <b>{p.cliente.nombre}</b>
                                <span>
                                    {palletsYCajones(
                                        resumen(p.items, productos),
                                    )}
                                </span>
                            </Tooltip>
                        </Marker>
                    ) : null,
                )}
            </MapContainer>
            <div className="pointer-events-none absolute bottom-4 left-4 z-[400] rounded-md bg-white px-3 py-2.5 text-[12px] leading-[normal] text-grafito shadow-[0_2px_6px_rgba(0,0,0,0.12)]">
                <p className="flex items-center gap-2">
                    <span className="h-1 w-6 bg-verde" /> Recorrido de entrega
                </p>
                <p className="mt-1.5 flex items-center gap-2">
                    <span className="w-6 border-t-2 border-dashed border-[#8a8f99]" />{' '}
                    Regreso al depósito
                </p>
            </div>
            {paradas.length < hoja.pedidos.length && (
                <p className="absolute top-4 left-4 z-[400] rounded-lg bg-white px-3 py-2 text-[12px] text-amber-700 shadow-[0_2px_6px_rgba(0,0,0,0.12)]">
                    {plural(
                        hoja.pedidos.length - paradas.length,
                        'cliente no tiene',
                        'clientes no tienen',
                    )}{' '}
                    ubicación cargada: no se ven en el mapa.
                </p>
            )}
        </div>
    );
}

function googleMaps(hoja: Hoja) {
    const punto = (
        p: Punto & { direccion?: string | null; localidad?: string | null },
    ) =>
        tieneCoord(p)
            ? `${p.lat},${p.lng}`
            : [p.direccion, p.localidad].filter(Boolean).join(', ');
    const origen = punto(hoja.deposito);
    const paradas = hoja.pedidos.map((p) => punto(p.cliente)).filter(Boolean);
    const q = new URLSearchParams({
        api: '1',
        origin: origen,
        destination: origen,
        travelmode: 'driving',
        waypoints: paradas.join('|'),
    });

    return `https://www.google.com/maps/dir/?${q.toString()}`;
}

function Parada({
    letra,
    numero,
    titulo,
    children,
}: {
    letra?: string;
    numero?: number;
    titulo: string;
    children: React.ReactNode;
}) {
    return (
        <>
            <span
                className={cn(
                    'inline-flex size-7 shrink-0 items-center justify-center text-[13px] leading-[normal] font-semibold text-white',
                    letra
                        ? 'rounded-md bg-verde-oscuro'
                        : 'rounded-full bg-verde',
                )}
            >
                {letra ?? numero}
            </span>
            <div className="min-w-0 flex-1 leading-[normal]">
                <p className="text-[15px] font-semibold text-tinta">{titulo}</p>
                {children}
            </div>
        </>
    );
}

export default function HojaRutaShow({
    hoja,
    productos,
    choferes,
    camiones,
}: Props) {
    const { auth } = usePage().props;
    const editable =
        auth.user.permisos.hoja_ruta === 'editar' && !auth.user.es_chofer;
    const despachada = hoja.estado === 'despachada';
    const [arrastrado, setArrastrado] = useState<number | null>(null);
    const deposito = hoja.deposito;
    const est = estimar(
        [deposito, ...hoja.pedidos.map((p) => p.cliente), deposito],
        hoja.pedidos.length,
    );
    const carga = resumen(
        hoja.pedidos.flatMap((p) => p.items),
        productos,
    );
    const direccionDeposito = [deposito.direccion, deposito.localidad]
        .filter(Boolean)
        .join(', ');
    const actualizar = (datos: {
        orden?: number[];
        optimizar?: boolean;
        camion?: string | null;
        chofer_id?: string | null;
    }) =>
        router.put(hojaRuta.update.url(hoja.id), datos, {
            preserveScroll: true,
            preserveState: true,
        });
    const mover = (desde: number, hasta: number) => {
        if (hasta < 0 || hasta >= hoja.pedidos.length || desde === hasta) {
            return;
        }

        const ids = hoja.pedidos.map((p) => p.id);
        ids.splice(hasta, 0, ...ids.splice(desde, 1));
        actualizar({ orden: ids });
    };
    const whatsapp = () => {
        const lineas = [
            `*Hoja de ruta HR-${String(hoja.id).padStart(4, '0')}* · ${fecha(hoja.fecha)}`,
            `Salida: ${deposito.nombre}${direccionDeposito ? ` (${direccionDeposito})` : ''}`,
            ...hoja.pedidos.map(
                (p, i) =>
                    `${i + 1}. ${p.cliente.nombre} — ${[p.cliente.direccion, p.cliente.localidad].filter(Boolean).join(', ')} · ${horario(p.cliente.horario_desde, p.cliente.horario_hasta)} · ${numeroPedido(p.id)}: ${palletsYCajones(resumen(p.items, productos))}`,
            ),
            `Recorrido: ${googleMaps(hoja)}`,
        ];
        window.open(
            `https://wa.me/?text=${encodeURIComponent(lineas.join('\n'))}`,
            '_blank',
            'noopener',
        );
    };

    return (
        <>
            <Head
                title={`Hoja de ruta HR-${String(hoja.id).padStart(4, '0')}`}
            />
            <Encabezado
                migas={[
                    {
                        label: 'Hoja de ruta',
                        href: hojaRuta.index.url({
                            query: { fecha: hoja.fecha },
                        }),
                    },
                    { label: `HR-${String(hoja.id).padStart(4, '0')}` },
                ]}
                volver={hojaRuta.index.url({ query: { fecha: hoja.fecha } })}
                titulo={`Hoja de ruta HR-${String(hoja.id).padStart(4, '0')}`}
                bajada={`${plural(hoja.pedidos.length, 'parada', 'paradas')} · ${est.km} km · ${est.tiempo} estimadas · Creada por ${hoja.creador?.name ?? 'el sistema'} el ${fecha(hoja.created_at)}`}
                acciones={
                    <span className="flex items-center gap-3 print:hidden">
                        <Boton
                            variante="secundario"
                            icono="reporte"
                            onClick={() => window.print()}
                        >
                            Imprimir hoja de ruta
                        </Boton>
                        <Boton
                            variante="secundario"
                            icono="whatsapp"
                            onClick={whatsapp}
                        >
                            Enviar por WhatsApp
                        </Boton>
                        {editable && (
                            <Boton
                                icono="camion"
                                disabled={despachada}
                                onClick={() =>
                                    router.post(
                                        hojaRuta.despachar.url(hoja.id),
                                        {},
                                        { preserveScroll: true },
                                    )
                                }
                            >
                                {despachada
                                    ? 'Despachada'
                                    : 'Confirmar y despachar'}
                            </Boton>
                        )}
                    </span>
                }
            />

            {/* Columna de la derecha: 520 de 1680 en el Figma, en proporción. */}
            <div className="mt-6 grid grid-cols-[minmax(0,1fr)_30.95%] items-start gap-6 print:block">
                <Tarjeta className="print:hidden">
                    <div className="flex h-[68px] items-center justify-between border-b border-linea-suave px-6">
                        <h2 className="text-[18px] leading-6 font-semibold text-tinta">
                            Recorrido
                        </h2>
                        <span className="flex gap-3">
                            <a
                                href={googleMaps(hoja)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex h-[35px] items-center gap-1.5 rounded-lg border border-borde bg-white pr-3.5 pl-3 text-[13px] font-medium text-grafito hover:bg-cabecera"
                            >
                                <Icono nombre="ubicacion" size={16} /> Abrir en
                                Google Maps
                            </a>
                            {editable && !despachada && (
                                <Boton
                                    variante="secundario"
                                    icono="ruta"
                                    onClick={() =>
                                        actualizar({ optimizar: true })
                                    }
                                >
                                    Optimizar ruta
                                </Boton>
                            )}
                        </span>
                    </div>
                    <Mapa hoja={hoja} productos={productos} />
                </Tarjeta>

                <div className="space-y-6">
                    <Tarjeta className="p-6">
                        <h2 className="text-[18px] leading-6 font-semibold text-tinta">
                            Orden de entrega
                        </h2>
                        <p className="mt-1 text-[14px] leading-[18px] text-tinta-2">
                            {editable && !despachada
                                ? 'Arrastrá las paradas para cambiar el orden. El recorrido se recalcula solo.'
                                : 'Paradas en el orden en que se entregan.'}
                        </p>
                        <ol className="mt-2">
                            <li className="flex gap-3 border-b border-linea-suave py-3.5">
                                <Parada
                                    letra="D"
                                    titulo={`Salida · ${deposito.nombre}`}
                                >
                                    <p className="mt-1 text-[13px] text-tinta-2">
                                        {direccionDeposito}
                                    </p>
                                </Parada>
                            </li>
                            {hoja.pedidos.map((p, i) => (
                                <li
                                    key={p.id}
                                    draggable={editable && !despachada}
                                    onDragStart={() => setArrastrado(i)}
                                    onDragOver={(e) => e.preventDefault()}
                                    onDrop={() => {
                                        if (arrastrado !== null) {
                                            mover(arrastrado, i);
                                        }

                                        setArrastrado(null);
                                    }}
                                    className={cn(
                                        'group flex gap-3 border-b border-linea-suave py-3.5',
                                        editable &&
                                            !despachada &&
                                            'cursor-grab',
                                        arrastrado === i && 'opacity-50',
                                    )}
                                >
                                    <Parada
                                        numero={i + 1}
                                        titulo={p.cliente.nombre}
                                    >
                                        <p className="mt-1 text-[13px] text-tinta-2">
                                            {[
                                                p.cliente.direccion,
                                                p.cliente.localidad,
                                                p.cliente.provincia,
                                            ]
                                                .filter(Boolean)
                                                .join(', ')}
                                        </p>
                                        <p className="mt-1 text-[12px] font-medium text-grafito">
                                            {horario(
                                                p.cliente.horario_desde,
                                                p.cliente.horario_hasta,
                                            )}
                                        </p>
                                        <p className="mt-1 flex items-center gap-2 text-[12px] text-tinta-2">
                                            <span className="rounded bg-verde-50 px-1.5 py-0.5 font-semibold text-verde-texto">
                                                {numeroPedido(p.id)}
                                            </span>
                                            {palletsYCajones(
                                                resumen(p.items, productos),
                                            )}
                                            <span
                                                className={cn(
                                                    'ml-auto rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                                    COLOR_ESTADO[p.estado],
                                                )}
                                            >
                                                {ESTADOS[p.estado] ?? p.estado}
                                            </span>
                                        </p>
                                    </Parada>
                                    {editable && !despachada && (
                                        <span className="flex flex-col opacity-0 group-hover:opacity-100 focus-within:opacity-100 print:hidden">
                                            <button
                                                type="button"
                                                aria-label="Subir parada"
                                                onClick={() => mover(i, i - 1)}
                                                className="cursor-pointer text-tinta-2 hover:text-tinta"
                                            >
                                                <Icono
                                                    nombre="chevron-arriba"
                                                    size={18}
                                                />
                                            </button>
                                            <button
                                                type="button"
                                                aria-label="Bajar parada"
                                                onClick={() => mover(i, i + 1)}
                                                className="cursor-pointer text-tinta-2 hover:text-tinta"
                                            >
                                                <Icono
                                                    nombre="chevron-abajo"
                                                    size={18}
                                                />
                                            </button>
                                        </span>
                                    )}
                                </li>
                            ))}
                            <li className="flex gap-3 py-3.5">
                                <Parada
                                    letra="D"
                                    titulo={`Regreso · ${deposito.nombre}`}
                                >
                                    <p className="mt-1 text-[13px] text-tinta-2">
                                        {direccionDeposito}
                                    </p>
                                </Parada>
                            </li>
                        </ol>
                    </Tarjeta>

                    <Tarjeta className="p-6">
                        <h2 className="text-[18px] leading-6 font-semibold text-tinta">
                            Transporte
                        </h2>
                        <p className="mt-1 text-[14px] leading-[18px] text-tinta-2">
                            Camión y chofer asignados a esta hoja de ruta.
                        </p>
                        <div className="mt-4 grid grid-cols-2 gap-3">
                            <label className="block">
                                <span className="mb-2 block text-[14px] leading-[19px] font-medium text-tinta">
                                    Camión
                                </span>
                                <span className="relative block">
                                    <Icono
                                        nombre="camion"
                                        size={18}
                                        className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-tinta-2"
                                    />
                                    <input
                                        list="camiones-hoja"
                                        disabled={!editable}
                                        defaultValue={hoja.camion ?? ''}
                                        onBlur={(e) =>
                                            e.target.value !==
                                                (hoja.camion ?? '') &&
                                            actualizar({
                                                camion:
                                                    e.target.value.toUpperCase() ||
                                                    null,
                                            })
                                        }
                                        placeholder="Patente"
                                        className="h-12 w-full rounded-lg border border-borde bg-white pr-[42px] pl-[42px] text-[15px] text-tinta uppercase outline-none placeholder:normal-case focus:border-verde disabled:bg-cabecera"
                                    />
                                    <Icono
                                        nombre="chevron-abajo"
                                        size={18}
                                        className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-tinta-2"
                                    />
                                    <datalist id="camiones-hoja">
                                        {camiones.map((c) => (
                                            <option key={c} value={c} />
                                        ))}
                                    </datalist>
                                </span>
                            </label>
                            <label className="block">
                                <span className="mb-2 block text-[14px] leading-[19px] font-medium text-tinta">
                                    Chofer
                                </span>
                                <span className="relative block">
                                    <Icono
                                        nombre="usuario"
                                        size={18}
                                        className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-tinta-2"
                                    />
                                    <select
                                        disabled={!editable}
                                        value={hoja.chofer_id ?? ''}
                                        onChange={(e) =>
                                            actualizar({
                                                chofer_id:
                                                    e.target.value || null,
                                            })
                                        }
                                        className="h-12 w-full appearance-none rounded-lg border border-borde bg-white pr-[42px] pl-[42px] text-[15px] text-tinta outline-none focus:border-verde disabled:bg-cabecera"
                                    >
                                        <option value="">Sin asignar</option>
                                        {choferes.map((c) => (
                                            <option key={c.id} value={c.id}>
                                                {c.name}
                                            </option>
                                        ))}
                                    </select>
                                    <Icono
                                        nombre="chevron-abajo"
                                        size={18}
                                        className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-tinta-2"
                                    />
                                </span>
                            </label>
                        </div>
                        <p className="mt-4 flex justify-between border-b border-linea-suave py-3 text-[14px] leading-[18px]">
                            <span className="text-tinta-2">Carga total</span>
                            <span className="font-semibold text-tinta">
                                {palletsYCajones(carga)}
                            </span>
                        </p>
                    </Tarjeta>
                </div>
            </div>
        </>
    );
}
