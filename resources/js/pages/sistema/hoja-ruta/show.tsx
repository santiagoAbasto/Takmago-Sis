import { Head, router, usePage } from '@inertiajs/react';
import L from 'leaflet';
import type { LeafletMouseEvent } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { GripVertical } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
import { Boton, Confirmar, Encabezado, Tarjeta } from '@/components/takmago/ui';
import { sumar, unir, useSistema } from '@/lib/sistema';
import type { Sistema } from '@/lib/sistema';
import type { Cantidad, Cliente, Opcion, Producto } from '@/lib/takmago';
import {
    COLOR_ESTADO,
    fecha,
    horario,
    numeroPedido,
    plural,
} from '@/lib/takmago';
import { cn } from '@/lib/utils';
import hojaRuta from '@/routes/sistema/hoja-ruta';

type Punto = { lat: number | null; lng: number | null };
type LatLng = [number, number];
type Pedido = {
    id: number;
    estado: string;
    cliente: Cliente;
    items: Cantidad[];
};
type Desvio = { tramo: number; lat: number; lng: number };
/** Recorrido por calles que calcula el servidor (App\Support\Ruteo). */
type Ruta = {
    /** Pedido de cada parada; null = depósito (al salir y al volver). */
    paradas: (number | null)[];
    /** De cada parada a la siguiente; el último es la vuelta al depósito. */
    tramos: { metros: number; segundos: number }[];
    geometria: LatLng[];
    /** Índice de la geometría donde queda cada parada. */
    cortes: number[];
    motor: 'osrm' | 'recta';
};
type Hoja = {
    id: number;
    fecha: string;
    estado: 'armada' | 'despachada' | 'cancelada';
    chofer_id: number | null;
    camion: string | null;
    created_at: string;
    ruta: Ruta | null;
    desvios: Desvio[] | null;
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

/** Minutos que se calculan por cada entrega. */
const MINUTOS_POR_PARADA = 15;

/** Sin horario del primer cliente, el camión sale a esta hora. */
const SALIDA_POR_DEFECTO = 6 * 60;

const tieneCoord = <T extends Punto>(
    p: T,
): p is T & { lat: number; lng: number } => p.lat !== null && p.lng !== null;

/** Distancia en metros entre dos puntos (en línea recta). */
function metros(a: LatLng, b: LatLng) {
    const rad = Math.PI / 180;
    const h =
        Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 +
        Math.cos(a[0] * rad) *
            Math.cos(b[0] * rad) *
            Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;

    return 12_742_000 * Math.asin(Math.sqrt(h));
}

/**
 * El recorrido del servidor o, si todavía no tiene (sin ubicación del depósito), uno en línea recta con la
 * misma forma: distancia × 1,3 por las calles a 50 km/h.
 */
function rutaDe(hoja: Hoja): Ruta | null {
    if (hoja.ruta) {
        return hoja.ruta;
    }

    const deposito = hoja.deposito;
    const conCoord = hoja.pedidos.filter((p) => tieneCoord(p.cliente));

    if (!tieneCoord(deposito) || conCoord.length === 0) {
        return null;
    }

    const puntos: LatLng[] = [
        [deposito.lat, deposito.lng],
        ...conCoord.map((p): LatLng => [p.cliente.lat!, p.cliente.lng!]),
        [deposito.lat, deposito.lng],
    ];

    return {
        paradas: [null, ...conCoord.map((p) => p.id), null],
        tramos: puntos.slice(1).map((p, i) => {
            const m = metros(puntos[i], p) * 1.3;

            return {
                metros: Math.round(m),
                segundos: Math.round(m / (50 / 3.6)),
            };
        }),
        geometria: puntos,
        cortes: puntos.map((_, i) => i),
        motor: 'recta',
    };
}

/** "07:05" de minutos desde la medianoche. */
function reloj(minutos: number) {
    const m = ((Math.round(minutos) % 1440) + 1440) % 1440;

    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function aMinutos(horaTexto: string | null) {
    if (!horaTexto) {
        return null;
    }

    const [h, m] = horaTexto.split(':').map(Number);

    return h * 60 + (m || 0);
}

/**
 * Horarios estimados: el camión sale para llegar al primer cliente cuando abre (o a las 06:00) y en cada
 * parada se calculan 15 minutos de descarga.
 */
function horarios(ruta: Ruta | null, hoja: Hoja) {
    const llegadas = new Map<number, number>();

    if (!ruta || ruta.tramos.length === 0) {
        return { salida: null, llegadas, regreso: null };
    }

    const primero = hoja.pedidos.find((p) => p.id === ruta.paradas[1]);
    const abre = aMinutos(primero?.cliente.horario_desde ?? null);
    const salida =
        abre !== null
            ? abre - ruta.tramos[0].segundos / 60
            : SALIDA_POR_DEFECTO;
    let ahora = salida;

    ruta.tramos.forEach((t, i) => {
        ahora += t.segundos / 60;
        const pedido = ruta.paradas[i + 1];

        if (pedido !== null && pedido !== undefined) {
            llegadas.set(pedido, ahora);
            ahora += MINUTOS_POR_PARADA;
        }
    });

    return { salida, llegadas, regreso: ahora };
}

/** "215 km · 5 h 30 min" del recorrido completo, con las descargas. */
function totales(ruta: Ruta | null) {
    if (!ruta) {
        return null;
    }

    const paradas = ruta.paradas.filter((p) => p !== null).length;
    const minutos = Math.round(
        ruta.tramos.reduce((a, t) => a + t.segundos, 0) / 60 +
            paradas * MINUTOS_POR_PARADA,
    );

    return {
        km: Math.round(ruta.tramos.reduce((a, t) => a + t.metros, 0) / 1000),
        tiempo: `${Math.floor(minutos / 60)} h ${minutos % 60} min`,
    };
}

function carga(s: Sistema, items: Cantidad[], productos: Producto[]) {
    return unir(s, sumar(s, items, productos));
}

const icono = (texto: string, deposito = false) =>
    L.divIcon({
        className: '',
        html: `<span class="takmago-marcador${deposito ? ' takmago-marcador--deposito' : ''}">${texto}</span>`,
        iconSize: [38, 38],
        iconAnchor: [19, 19],
    });

/** Punto por el que se obliga a pasar el recorrido: se arrastra para moverlo y con un clic se saca. */
const iconoDesvio = L.divIcon({
    className: '',
    html: '<span class="takmago-desvio"></span>',
    iconSize: [14, 14],
    iconAnchor: [7, 7],
});

function Encuadre({ puntos }: { puntos: LatLng[] }) {
    const mapa = useMap();

    useEffect(() => {
        if (puntos.length) {
            mapa.fitBounds(L.latLngBounds(puntos), { padding: [60, 60] });
        }
    }, [mapa, JSON.stringify(puntos)]); // eslint-disable-line react-hooks/exhaustive-deps

    return null;
}

const mismos = (a: Desvio[], b: Desvio[]) =>
    JSON.stringify(a) === JSON.stringify(b);

/** Índice del vértice de la línea más cercano a un punto. */
function masCercano(linea: LatLng[], p: LatLng) {
    let mejor = 0;
    let distancia = Infinity;

    linea.forEach((v, i) => {
        const d = (v[0] - p[0]) ** 2 + (v[1] - p[1]) ** 2;

        if (d < distancia) {
            [mejor, distancia] = [i, d];
        }
    });

    return mejor;
}

/**
 * Las líneas del recorrido, una por tramo (de parada a parada), y los desvíos.
 * Arrastrar una línea agrega un desvío en ese tramo y lo mueve con el mouse; mientras no se recalcula, el tramo
 * cambiado se ve en línea recta pasando por sus desvíos.
 */
function Recorrido({
    ruta,
    guardados,
    desvios,
    editable,
    onCambio,
}: {
    ruta: Ruta;
    guardados: Desvio[];
    desvios: Desvio[];
    editable: boolean;
    onCambio: (d: Desvio[]) => void;
}) {
    const mapa = useMap();
    const actuales = useRef(desvios);
    actuales.current = desvios;

    const parada = (i: number) => ruta.geometria[ruta.cortes[i]];
    const tramos = ruta.tramos.map((_, t) => {
        const propios = desvios.filter((d) => d.tramo === t);
        const cambio = !mismos(
            propios,
            guardados.filter((d) => d.tramo === t),
        );

        return cambio
            ? [
                  parada(t),
                  ...propios.map((d): LatLng => [d.lat, d.lng]),
                  parada(t + 1),
              ]
            : ruta.geometria.slice(ruta.cortes[t], ruta.cortes[t + 1] + 1);
    });

    /** Agrega un desvío donde se apretó la línea y lo arrastra hasta que se suelta el mouse. */
    const arrastrar = (t: number, e: LeafletMouseEvent) => {
        if (!editable || e.originalEvent.button !== 0) {
            return;
        }

        L.DomEvent.stop(e.originalEvent);
        const punto: LatLng = [e.latlng.lat, e.latlng.lng];
        // Ordenado como va la línea: el desvío nuevo queda entre los que ya tiene el tramo.
        const linea = tramos[t];
        const posicion = masCercano(linea, punto);
        const delTramo = actuales.current.filter((d) => d.tramo === t);
        const antes = delTramo.filter(
            (d) => masCercano(linea, [d.lat, d.lng]) <= posicion,
        ).length;
        const nuevo: Desvio = { tramo: t, lat: punto[0], lng: punto[1] };
        const resto = actuales.current.filter((d) => d.tramo !== t);
        const lista = [
            ...resto,
            ...delTramo.slice(0, antes),
            nuevo,
            ...delTramo.slice(antes),
        ];
        onCambio(lista);

        mapa.dragging.disable();
        const mover = (ev: LeafletMouseEvent) => {
            nuevo.lat = ev.latlng.lat;
            nuevo.lng = ev.latlng.lng;
            onCambio([...actuales.current]);
        };
        const soltar = () => {
            mapa.off('mousemove', mover);
            mapa.off('mouseup', soltar);
            document.removeEventListener('mouseup', soltar);
            mapa.dragging.enable();
        };
        mapa.on('mousemove', mover);
        mapa.on('mouseup', soltar);
        document.addEventListener('mouseup', soltar);
    };

    const ultimo = ruta.tramos.length - 1;

    return (
        <>
            {tramos.map((linea, t) => (
                <Polyline
                    key={`${t}-${t === ultimo ? 'v' : 'i'}`}
                    positions={linea}
                    className={editable ? 'takmago-tramo-editable' : undefined}
                    pathOptions={
                        t === ultimo
                            ? {
                                  color: '#9CA0A6',
                                  weight: 2.5,
                                  dashArray: '6 6',
                              }
                            : { color: '#2E8540', weight: 4 }
                    }
                    eventHandlers={{ mousedown: (e) => arrastrar(t, e) }}
                />
            ))}
            {desvios.map((d, i) => (
                <Marker
                    key={`${i}-${d.tramo}`}
                    position={[d.lat, d.lng]}
                    icon={iconoDesvio}
                    draggable={editable}
                    title={
                        editable
                            ? 'Arrastrá para mover · clic para sacar'
                            : undefined
                    }
                    eventHandlers={{
                        dragend: (e) => {
                            const { lat, lng } = (
                                e.target as L.Marker
                            ).getLatLng();
                            onCambio(
                                desvios.map((x, j) =>
                                    j === i ? { ...x, lat, lng } : x,
                                ),
                            );
                        },
                        click: () =>
                            editable &&
                            onCambio(desvios.filter((_, j) => j !== i)),
                    }}
                />
            ))}
        </>
    );
}

function Mapa({
    hoja,
    ruta,
    etiquetas,
    salida,
    editable,
}: {
    hoja: Hoja;
    ruta: Ruta | null;
    etiquetas: Map<number, string>;
    salida: string | null;
    editable: boolean;
}) {
    const deposito = hoja.deposito;
    const conCoord = hoja.pedidos.filter((p) => tieneCoord(p.cliente));
    const encuadre: LatLng[] = [deposito, ...conCoord.map((p) => p.cliente)]
        .filter(tieneCoord)
        .map((p) => [p.lat, p.lng]);
    const guardados = hoja.desvios ?? [];
    const [desvios, setDesvios] = useState<Desvio[]>(guardados);
    const [recalculando, setRecalculando] = useState(false);

    // Un recorrido nuevo del servidor (recalculado, reordenado u optimizado) reemplaza lo que se estaba editando.
    const version = JSON.stringify([
        hoja.ruta?.geometria.length,
        hoja.ruta?.cortes,
        guardados,
    ]);
    useEffect(() => setDesvios(hoja.desvios ?? []), [version]); // eslint-disable-line react-hooks/exhaustive-deps

    const recalcular = () =>
        router.post(
            hojaRuta.recalcular.url({ hojaRuta: hoja.id }),
            { desvios },
            {
                preserveScroll: true,
                preserveState: true,
                onStart: () => setRecalculando(true),
                onFinish: () => setRecalculando(false),
            },
        );

    return (
        // `isolate`: Leaflet usa z-index de hasta 1000 en sus capas y controles; así quedan contenidos acá
        // y el menú lateral (z-50) y los diálogos se dibujan por encima del mapa.
        <div className="relative isolate h-[420px] sm:h-[560px] lg:h-[760px]">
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
                <Encuadre puntos={encuadre} />
                {ruta && ruta.tramos.length > 0 && (
                    <Recorrido
                        ruta={ruta}
                        guardados={guardados}
                        desvios={desvios}
                        editable={editable && hoja.ruta !== null}
                        onCambio={setDesvios}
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
                            <span>
                                {salida
                                    ? `Salida ${salida}`
                                    : 'Salida y regreso'}
                            </span>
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
                                <span>{etiquetas.get(p.id)}</span>
                            </Tooltip>
                        </Marker>
                    ) : null,
                )}
            </MapContainer>
            {editable && hoja.ruta && (
                <p className="pointer-events-none absolute top-4 left-4 z-[400] flex max-w-[calc(100%-80px)] items-center gap-2 rounded-md bg-white py-1.5 pr-3 pl-1.5 text-[12px] leading-[normal] text-tinta-2 shadow-[0_2px_6px_rgba(0,0,0,0.12)]">
                    <span className="shrink-0 rounded bg-verde-50 px-1.5 py-0.5 text-[11px] font-semibold text-verde-texto">
                        Editable
                    </span>
                    <span className="truncate">
                        Arrastrá los puntos o la línea para ajustar el recorrido
                    </span>
                </p>
            )}
            <div className="pointer-events-none absolute bottom-4 left-4 z-[400] rounded-md bg-white px-3 py-2.5 text-[12px] leading-[normal] text-grafito shadow-[0_2px_6px_rgba(0,0,0,0.12)]">
                <p className="flex items-center gap-2">
                    <span className="h-1 w-6 bg-verde" /> Recorrido de entrega
                </p>
                <p className="mt-1.5 flex items-center gap-2">
                    <span className="w-6 border-t-2 border-dashed border-[#8a8f99]" />{' '}
                    Regreso al depósito
                </p>
            </div>
            {editable && (
                <Boton
                    icono="ruta"
                    disabled={recalculando}
                    onClick={recalcular}
                    className="absolute right-4 bottom-4 z-[400] print:hidden"
                >
                    {recalculando ? 'Recalculando…' : 'Recalcular ruta'}
                </Boton>
            )}
            {conCoord.length < hoja.pedidos.length && (
                <p
                    className={cn(
                        'absolute left-4 z-[400] rounded-lg bg-white px-3 py-2 text-[12px] text-amber-700 shadow-[0_2px_6px_rgba(0,0,0,0.12)]',
                        editable && hoja.ruta ? 'top-14' : 'top-4',
                    )}
                >
                    {plural(
                        hoja.pedidos.length - conCoord.length,
                        'cliente no tiene',
                        'clientes no tienen',
                    )}{' '}
                    ubicación cargada: no se ven en el mapa.
                </p>
            )}
        </div>
    );
}

/** Horario del cliente: "Abierto 07:00 a 15:00 hs" en Recyclamen, como el resto de su Figma. */
function abierto(s: Sistema, desde: string | null, hasta: string | null) {
    if (s.slug !== 'recyclamen') {
        return horario(desde, hasta);
    }

    return desde && hasta
        ? `Abierto ${desde.slice(0, 5)} a ${hasta.slice(0, 5)} hs`
        : 'Sin horario cargado';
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
    const sistema = useSistema();
    const editable =
        auth.user.permisos.hoja_ruta === 'editar' && !auth.user.es_chofer;
    // Despachada o cancelada, la hoja ya no se reordena ni se despacha.
    const despachada = hoja.estado !== 'armada';
    const cancelada = hoja.estado === 'cancelada';
    const [cancelar, setCancelar] = useState(false);
    const deposito = hoja.deposito;
    const ruta = rutaDe(hoja);
    const est = totales(ruta);
    const eta = horarios(ruta, hoja);
    const cargaDe = (p: Pedido) => carga(sistema, p.items, productos);
    // Etiqueta del mapa: "09:10 · 2 paquetes y 14 unidades".
    const etiquetas = new Map(
        hoja.pedidos.map((p) => {
            const llega = eta.llegadas.get(p.id);

            return [
                p.id,
                llega !== undefined
                    ? `${reloj(llega)} · ${cargaDe(p)}`
                    : cargaDe(p),
            ];
        }),
    );
    const cargaTotal = carga(
        sistema,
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
        router.put(hojaRuta.update.url({ hojaRuta: hoja.id }), datos, {
            preserveScroll: true,
            preserveState: true,
        });
    const ordenar = editable && !despachada;
    const { paradas, arrastrado, guardando, lista, mover, empezarArrastre } =
        useOrdenParadas(hoja);
    return (
        <>
            <Head
                title={`Hoja de ruta HR-${String(hoja.id).padStart(4, '0')}`}
            />
            <Encabezado
                migas={[
                    {
                        label: 'Hoja de ruta',
                        href: hojaRuta.index.url(
                            {},
                            {
                                query: { fecha: hoja.fecha },
                            },
                        ),
                    },
                    { label: `HR-${String(hoja.id).padStart(4, '0')}` },
                ]}
                volver={hojaRuta.index.url(
                    {},
                    { query: { fecha: hoja.fecha } },
                )}
                titulo={`Hoja de ruta HR-${String(hoja.id).padStart(4, '0')}`}
                bajada={[
                    plural(hoja.pedidos.length, 'parada', 'paradas'),
                    est && `${est.km} km`,
                    est && `${est.tiempo} estimadas`,
                    `Creada por ${hoja.creador?.name ?? 'el sistema'} el ${fecha(hoja.created_at)}`,
                ]
                    .filter(Boolean)
                    .join(' · ')}
                acciones={
                    <span className="flex flex-wrap items-center gap-3 print:hidden">
                        <Boton
                            variante="secundario"
                            icono="reporte"
                            onClick={() => window.print()}
                        >
                            Imprimir hoja de ruta
                        </Boton>
                        {editable && (
                            <Boton
                                icono="camion"
                                disabled={despachada}
                                onClick={() =>
                                    router.post(
                                        hojaRuta.despachar.url({
                                            hojaRuta: hoja.id,
                                        }),
                                        {},
                                        { preserveScroll: true },
                                    )
                                }
                            >
                                {cancelada
                                    ? 'Cancelada'
                                    : despachada
                                      ? 'Finalizada'
                                      : 'Confirmar y despachar'}
                            </Boton>
                        )}
                        {editable && !cancelada && (
                            <Boton
                                variante="secundario"
                                onClick={() => setCancelar(true)}
                            >
                                Cancelar hoja de ruta
                            </Boton>
                        )}
                    </span>
                }
            />

            {/* Columna de la derecha: 520 de 1680 en el Figma, en proporción. */}
            <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_30.95%] print:block">
                <Tarjeta className="print:hidden">
                    <div className="flex min-h-[68px] flex-wrap items-center justify-between gap-3 border-b border-linea-suave px-4 py-4 sm:px-6">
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
                    <Mapa
                        hoja={hoja}
                        ruta={ruta}
                        etiquetas={etiquetas}
                        salida={eta.salida !== null ? reloj(eta.salida) : null}
                        editable={editable && !despachada}
                    />
                </Tarjeta>

                <div className="space-y-6">
                    <Tarjeta className="p-6">
                        <h2 className="text-[18px] leading-6 font-semibold text-tinta">
                            Orden de entrega
                        </h2>
                        <p className="mt-1 text-[14px] leading-[18px] text-tinta-2">
                            {ordenar
                                ? 'Tomá una parada desde la manija y arrastrala, o usá las flechas. La ruta y los horarios se recalculan solos.'
                                : 'Paradas en el orden en que se entregan.'}
                        </p>
                        <p
                            aria-live="polite"
                            className={cn(
                                'mt-1 h-4 text-[12px] leading-4 font-medium text-verde-texto transition-opacity',
                                guardando ? 'opacity-100' : 'opacity-0',
                            )}
                        >
                            {guardando &&
                                'Guardando el orden y recalculando la ruta…'}
                        </p>
                        <ol ref={lista} className="mt-2">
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
                            {paradas.map((p, i) => (
                                <li
                                    key={p.id}
                                    data-parada={p.id}
                                    className={cn(
                                        'group flex gap-3 border-b border-linea-suave py-3.5',
                                        arrastrado === p.id &&
                                            'relative z-10 -mx-3 rounded-lg border-transparent bg-white px-3 shadow-[0_8px_24px_rgba(16,24,20,0.18)] ring-2 ring-verde',
                                    )}
                                >
                                    {ordenar && (
                                        <button
                                            type="button"
                                            aria-label={`Mover la parada ${i + 1} (${p.cliente.nombre}): arrastrá o usá las flechas del teclado`}
                                            title="Arrastrá para cambiar el orden"
                                            disabled={guardando}
                                            onPointerDown={(e) =>
                                                empezarArrastre(e, p.id)
                                            }
                                            onKeyDown={(e) => {
                                                if (e.key === 'ArrowUp') {
                                                    e.preventDefault();
                                                    mover(i, i - 1);
                                                }

                                                if (e.key === 'ArrowDown') {
                                                    e.preventDefault();
                                                    mover(i, i + 1);
                                                }
                                            }}
                                            className={cn(
                                                '-ml-1.5 flex w-6 shrink-0 touch-none items-start justify-center self-stretch rounded-md pt-1 text-tinta-3 outline-none hover:bg-cabecera hover:text-tinta focus-visible:ring-2 focus-visible:ring-verde disabled:cursor-wait disabled:opacity-50 print:hidden',
                                                arrastrado === p.id
                                                    ? 'cursor-grabbing text-verde'
                                                    : 'cursor-grab',
                                            )}
                                        >
                                            <GripVertical size={18} />
                                        </button>
                                    )}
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
                                            {abierto(
                                                sistema,
                                                p.cliente.horario_desde,
                                                p.cliente.horario_hasta,
                                            )}
                                        </p>
                                        <p className="mt-1 flex items-center gap-2 text-[12px] text-tinta-2">
                                            <span className="rounded bg-verde-50 px-1.5 py-0.5 font-semibold text-verde-texto">
                                                {numeroPedido(p.id)}
                                            </span>
                                            {cargaDe(p)}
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
                                    {ordenar && (
                                        <span className="flex flex-col print:hidden">
                                            <button
                                                type="button"
                                                aria-label="Subir parada"
                                                disabled={i === 0 || guardando}
                                                onClick={() => mover(i, i - 1)}
                                                className="cursor-pointer text-tinta-2 hover:text-tinta disabled:cursor-default disabled:opacity-30"
                                            >
                                                <Icono
                                                    nombre="chevron-arriba"
                                                    size={18}
                                                />
                                            </button>
                                            <button
                                                type="button"
                                                aria-label="Bajar parada"
                                                disabled={
                                                    i === paradas.length - 1 ||
                                                    guardando
                                                }
                                                onClick={() => mover(i, i + 1)}
                                                className="cursor-pointer text-tinta-2 hover:text-tinta disabled:cursor-default disabled:opacity-30"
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
                        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                                {cargaTotal}
                            </span>
                        </p>
                    </Tarjeta>
                </div>
            </div>
            <Confirmar
                abierto={cancelar}
                onCerrar={() => setCancelar(false)}
                titulo={`Cancelar la hoja HR-${String(hoja.id).padStart(4, '0')}`}
                texto="Los pedidos sin entregar vuelven a «Listo para entregar», sin hoja, y siguen descontando su stock para armarles otra hoja. Lo entregado queda como está."
                accion={hojaRuta.cancelar({ hojaRuta: hoja.id })}
                confirmar="Cancelar la hoja"
                cerrar="Volver"
            />
        </>
    );
}

/**
 * Orden de entrega editable: la lista se reacomoda en vivo mientras se arrastra (mouse, dedo o flechas del teclado),
 * las paradas se deslizan a su nuevo lugar y el orden se guarda al soltar. Mientras el servidor recalcula la ruta
 * se muestra el orden nuevo, no el anterior.
 */
function useOrdenParadas(hoja: Hoja) {
    const delServidor = hoja.pedidos.map((p) => p.id);
    const claveServidor = delServidor.join(',');
    const [orden, setOrden] = useState<number[]>(delServidor);
    const [arrastrado, setArrastrado] = useState<number | null>(null);
    const [guardando, setGuardando] = useState(false);
    const lista = useRef<HTMLOListElement>(null);
    const posiciones = useRef(new Map<number, number>());

    // Lo que manda el servidor (reordenado, optimizado) reemplaza el orden local.
    useEffect(
        () => setOrden(claveServidor.split(',').filter(Boolean).map(Number)),
        [claveServidor],
    );

    // Las demás paradas se deslizan hasta su lugar nuevo en vez de saltar.
    useLayoutEffect(() => {
        const filas =
            lista.current?.querySelectorAll<HTMLElement>('[data-parada]') ?? [];
        const nuevas = new Map<number, number>();

        filas.forEach((fila) => {
            const id = Number(fila.dataset.parada);
            const top = fila.getBoundingClientRect().top;
            const antes = posiciones.current.get(id);
            nuevas.set(id, top);

            if (antes !== undefined && antes !== top && id !== arrastrado) {
                fila.animate(
                    [
                        { transform: `translateY(${antes - top}px)` },
                        { transform: 'none' },
                    ],
                    {
                        duration: 160,
                        easing: 'ease-out',
                    },
                );
            }
        });
        posiciones.current = nuevas;
    }, [orden, arrastrado]);

    const porId = new Map(hoja.pedidos.map((p) => [p.id, p]));
    const paradas = orden
        .map((id) => porId.get(id))
        .filter((p): p is Pedido => p !== undefined);

    const guardar = (ids: number[]) => {
        if (ids.join(',') === claveServidor) {
            return;
        }

        setGuardando(true);
        router.put(
            hojaRuta.update.url({ hojaRuta: hoja.id }),
            { orden: ids },
            {
                preserveScroll: true,
                preserveState: true,
                onFinish: () => setGuardando(false),
                // Si no se pudo guardar, vuelve el orden que tiene el servidor.
                onError: () => setOrden(claveServidor.split(',').map(Number)),
            },
        );
    };

    const mover = (desde: number, hasta: number) => {
        if (hasta < 0 || hasta >= orden.length || desde === hasta) {
            return;
        }

        const ids = [...orden];
        ids.splice(hasta, 0, ...ids.splice(desde, 1));
        setOrden(ids);
        guardar(ids);
    };

    const empezarArrastre = (e: React.PointerEvent, id: number) => {
        if (e.button !== 0 || guardando) {
            return;
        }

        e.preventDefault();
        const resto = orden.filter((x) => x !== id);
        let actual = orden;
        setArrastrado(id);
        document.body.style.cursor = 'grabbing';
        document.body.style.userSelect = 'none';

        const seguir = (ev: PointerEvent) => {
            // Lugar nuevo: cuántas de las otras paradas quedan con su mitad por encima del puntero.
            const otras = [
                ...(lista.current?.querySelectorAll<HTMLElement>(
                    '[data-parada]',
                ) ?? []),
            ].filter((f) => Number(f.dataset.parada) !== id);
            const lugar = otras.filter((f) => {
                const r = f.getBoundingClientRect();

                return ev.clientY > r.top + r.height / 2;
            }).length;
            const ids = [...resto];
            ids.splice(lugar, 0, id);

            if (ids.join(',') !== actual.join(',')) {
                actual = ids;
                setOrden(ids);
            }

            // Cerca del borde de la pantalla, la página acompaña.
            if (ev.clientY < 70) {
                window.scrollBy(0, -14);
            } else if (ev.clientY > window.innerHeight - 70) {
                window.scrollBy(0, 14);
            }
        };

        const soltar = () => {
            window.removeEventListener('pointermove', seguir);
            window.removeEventListener('pointerup', soltar);
            window.removeEventListener('pointercancel', soltar);
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
            setArrastrado(null);
            guardar(actual);
        };

        window.addEventListener('pointermove', seguir);
        window.addEventListener('pointerup', soltar);
        window.addEventListener('pointercancel', soltar);
    };

    return { paradas, arrastrado, guardando, lista, mover, empezarArrastre };
}
