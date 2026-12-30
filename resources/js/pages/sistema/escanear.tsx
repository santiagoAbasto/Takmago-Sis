import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import { Camara } from '@/components/takmago/camara';
import { Icono } from '@/components/takmago/icono';
import {
    Badge,
    Boton,
    BotonIcono,
    Campo,
    Chip,
    Confirmar,
    Encabezado,
    INPUT,
    Lista,
    Tabla,
    Tarjeta,
    TarjetaTitulo,
    Td,
    Th,
    Ventana,
} from '@/components/takmago/ui';
import { texto, useSistema } from '@/lib/sistema';
import type { Producto } from '@/lib/takmago';
import {
    etiquetaProducto,
    fecha,
    fechaLarga,
    hora,
    numeroPedido,
} from '@/lib/takmago';
import { cn } from '@/lib/utils';
import escaneo from '@/routes/sistema/escaneo';
import pedidos from '@/routes/sistema/pedidos';

type Salida = {
    id: number;
    cajones: number;
    fecha: string;
    usuario: string | null;
    /** null: salió del stock general, con un ajuste. */
    pedido: number | null;
    /** Se puede deshacer: el pedido sigue en el depósito. */
    abierto: boolean;
    cliente: string | null;
    camion: string | null;
    chofer: string | null;
    motivo: string | null;
};

type EnLote = {
    codigo: string;
    armado: string;
    turno: string | null;
    armado_por: string | null;
    cargado_por: string | null;
    cajones: number;
    restante: number;
    salidas: Salida[];
};

type Pallet = EnLote & {
    producto_id: number;
    dia: string;
    deposito: string;
    vence: string | null;
    lote: EnLote[];
};

type Props = {
    codigo: string;
    pallet: Pallet | null;
    pendiente: number;
    pedido: {
        id: number;
        cliente: string;
        lineas: { producto_id: number; cajones: number; escaneado: number }[];
        pallets: {
            id: number;
            codigo: string;
            producto_id: number;
            cajones: number;
        }[];
    } | null;
    pedidos: { id: number; cliente: string; fecha_entrega: string }[];
    productos: Producto[];
};

function destino(s: Salida) {
    return s.pedido
        ? [
              `Pedido ${numeroPedido(s.pedido)}`,
              s.cliente,
              s.camion && `camión ${s.camion}`,
              s.chofer,
          ]
              .filter(Boolean)
              .join(' · ')
        : (s.motivo ?? 'Salió del stock general');
}

function Estado({ pallet }: { pallet: EnLote }) {
    return pallet.restante === pallet.cajones ? (
        <Badge className="bg-verde-50 text-verde-texto">En depósito</Badge>
    ) : pallet.restante > 0 ? (
        <Badge className="bg-amber-100 text-amber-900">Empezado</Badge>
    ) : (
        <Badge className="bg-gris text-tinta-2">Ya salió</Badge>
    );
}

/** Sacar el pallet del stock general: cuánto y por qué. Queda en «Ajustes de stock». */
function SacarDelStock({
    pallet,
    unidad,
    onCerrar,
}: {
    pallet: Pallet;
    unidad: string;
    onCerrar: () => void;
}) {
    const { data, setData, post, processing, errors } = useForm({
        codigo: pallet.codigo,
        cajones: pallet.restante,
        motivo: '',
    });

    return (
        <Ventana
            abierto
            onCerrar={onCerrar}
            titulo={`Sacar del stock el pallet ${pallet.codigo}`}
            bajada="No va a ningún pedido. Queda en «Ajustes de stock» con tu nombre, la fecha y el motivo."
            guardar="Sacar del stock"
            guardando={processing || !data.motivo.trim()}
            onGuardar={() =>
                post(escaneo.stock.url(), {
                    preserveScroll: true,
                    onSuccess: onCerrar,
                })
            }
        >
            <Campo
                label={`Cuántos ${unidad}`}
                error={errors.cajones ?? errors.codigo}
            >
                <input
                    type="number"
                    min={1}
                    max={pallet.restante}
                    value={data.cajones}
                    onChange={(e) => setData('cajones', Number(e.target.value))}
                    className={INPUT}
                />
            </Campo>
            <Campo label="Motivo" error={errors.motivo}>
                <textarea
                    value={data.motivo}
                    onChange={(e) => setData('motivo', e.target.value)}
                    maxLength={450}
                    rows={3}
                    placeholder="Ej.: se cayó al bajarlo del camión"
                    className={cn(INPUT, 'h-auto py-2.5')}
                />
            </Campo>
        </Ventana>
    );
}

/** Cuánto se pone cuando el pedido no espera el pallet entero. */
function SumarAlPedido({
    pallet,
    pedido,
    pendiente,
    producto,
}: {
    pallet: Pallet;
    pedido: number;
    pendiente: number;
    producto?: Producto;
}) {
    const sistema = useSistema();
    const { data, setData, post, processing, errors } = useForm({
        codigo: pallet.codigo,
        pedido,
        cajones: pendiente
            ? Math.min(pendiente, pallet.restante)
            : pallet.restante,
    });
    const enTexto = (n: number) =>
        texto(sistema, n, producto, { pallets: true });
    const demas = data.cajones - pendiente;

    return (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                post(escaneo.pedido.url(), { preserveScroll: true });
            }}
            className="space-y-3 rounded-[10px] bg-verde-50 p-4 ring-1 ring-verde ring-inset"
        >
            <p className="text-[15px] leading-5 text-tinta">
                {pendiente
                    ? `Al pedido ${numeroPedido(pedido)} le faltan ${enTexto(pendiente)} de este producto y el pallet trae ${enTexto(pallet.restante)}.`
                    : `El pedido ${numeroPedido(pedido)} no espera más de este producto. Si lo sumás, se agrega al pedido.`}
            </p>
            <div className="flex flex-wrap items-end gap-3">
                <Campo
                    label={`Cuántos ${sistema.unidades[sistema.unidades.cuenta][1]} ponés`}
                    className="w-full sm:w-[220px]"
                >
                    <input
                        type="number"
                        min={1}
                        max={pallet.restante}
                        value={data.cajones}
                        onChange={(e) =>
                            setData('cajones', Number(e.target.value))
                        }
                        className={INPUT}
                    />
                </Campo>
                <Boton
                    type="submit"
                    icono="check"
                    disabled={processing || data.cajones < 1}
                    className="h-12"
                >
                    Sumar al pedido
                </Boton>
            </div>
            {demas > 0 && (
                <p className="text-[13px] leading-[17px] text-grafito">
                    El pedido pasa a tener {enTexto(demas)} más y salen del
                    stock.
                </p>
            )}
            {(errors.cajones ?? errors.codigo) && (
                <p role="alert" className="text-[13px] text-red-700">
                    {errors.cajones ?? errors.codigo}
                </p>
            )}
        </form>
    );
}

export default function Escanear({
    codigo,
    pallet,
    pendiente,
    pedido,
    pedidos: abiertos,
    productos,
}: Props) {
    const { auth, errors } = usePage().props;
    const sistema = useSistema();
    const { permisos } = auth.user;
    const puedeSumar =
        permisos.escaneo === 'editar' &&
        (permisos.pedidos ?? 'ninguno') !== 'ninguno';
    const puedeSacar =
        permisos.escaneo === 'editar' && permisos.ajustes === 'editar';
    const unidad = sistema.unidades[sistema.unidades.cuenta][1];
    const porId = new Map(productos.map((p) => [p.id, p]));
    const producto = pallet ? porId.get(pallet.producto_id) : undefined;
    const enTexto = (n: number, p?: Producto) =>
        texto(sistema, n, p, { pallets: true });

    const campo = useRef<HTMLInputElement>(null);
    const ficha = useRef<HTMLDivElement>(null);
    const [leido, setLeido] = useState('');
    const [camara, setCamara] = useState(false);
    const [sacar, setSacar] = useState(false);
    const [quitar, setQuitar] = useState<{ id: number; codigo: string } | null>(
        null,
    );

    // El lector escribe como un teclado, esté donde esté el foco: lo que llega va al campo del código.
    useEffect(() => {
        const alCampo = (e: KeyboardEvent) => {
            const foco = document.activeElement?.tagName ?? '';

            if (
                e.key.length === 1 &&
                !e.metaKey &&
                !e.ctrlKey &&
                !['INPUT', 'SELECT', 'TEXTAREA'].includes(foco)
            ) {
                campo.current?.focus();
            }
        };
        addEventListener('keydown', alCampo);

        return () => removeEventListener('keydown', alCampo);
    }, []);

    // En el celular la ficha queda debajo de la cámara: sin esto parecería que no leyó nada.
    useEffect(() => {
        ficha.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, [pallet?.codigo]);

    const mirar = (query: { codigo?: string; pedido?: number | string }) =>
        router.get(
            escaneo.index.url(),
            Object.fromEntries(Object.entries(query).filter(([, v]) => v)),
            { preserveState: true, preserveScroll: true, replace: true },
        );

    /** Del QR completo solo hace falta el final, que es el número de pallet. */
    const leer = (lectura: string) => {
        const numero = lectura.match(/\d+\D\d+\s*$/)?.[0] ?? lectura.trim();
        setLeido('');

        if (!numero) {
            return;
        }

        if (pedido && puedeSumar) {
            router.post(
                escaneo.pedido.url(),
                { codigo: numero, pedido: pedido.id },
                { preserveState: true, preserveScroll: true },
            );
        } else {
            mirar({ codigo: numero });
        }
    };

    const aviso =
        errors.codigo ??
        (codigo && !pallet
            ? `No encontré el pallet «${codigo}» en ${sistema.nombre}. Revisá que la etiqueta sea de este sistema.`
            : null);

    return (
        <>
            <Head title="Escanear pallets" />
            <Encabezado
                titulo="Escanear pallets"
                bajada="Leé la etiqueta con el lector o con la cámara del celular: se suma al pedido o te muestra de cuándo es el pallet y a dónde fue."
            />

            <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_34%]">
                <div className="space-y-6">
                    <Tarjeta className="space-y-5 p-4 sm:p-6">
                        {puedeSumar && (
                            <Campo label="¿Para qué pedido?">
                                <Lista
                                    value={pedido?.id ?? ''}
                                    onChange={(e) =>
                                        mirar({
                                            pedido: e.target.value,
                                            codigo: pallet?.codigo,
                                        })
                                    }
                                >
                                    <option value="">
                                        Ninguno: solo ver el pallet
                                    </option>
                                    {abiertos.map((p) => (
                                        <option key={p.id} value={p.id}>
                                            {numeroPedido(p.id)} · {p.cliente} ·
                                            entrega {fecha(p.fecha_entrega)}
                                        </option>
                                    ))}
                                </Lista>
                            </Campo>
                        )}
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                leer(leido);
                            }}
                        >
                            <Campo label="Código de la etiqueta">
                                <input
                                    ref={campo}
                                    value={leido}
                                    onChange={(e) => setLeido(e.target.value)}
                                    // En el celular no: abriría el teclado encima de la cámara.
                                    autoFocus={
                                        !matchMedia('(pointer: coarse)').matches
                                    }
                                    autoComplete="off"
                                    placeholder="Pasá el lector, o escribí el número de pallet (285-1)"
                                    className={cn(INPUT, 'h-14 text-[16px]')}
                                />
                            </Campo>
                            <div className="mt-3 flex flex-wrap gap-3">
                                <Boton
                                    type="submit"
                                    icono="buscar"
                                    disabled={!leido.trim()}
                                    className="h-12 flex-1 sm:flex-none"
                                >
                                    {pedido && puedeSumar
                                        ? 'Sumar al pedido'
                                        : 'Ver pallet'}
                                </Boton>
                                <Boton
                                    variante="secundario"
                                    icono={camara ? 'cerrar' : 'camara'}
                                    onClick={() => setCamara(!camara)}
                                    className="h-12 flex-1 sm:flex-none"
                                >
                                    {camara ? 'Cerrar cámara' : 'Usar cámara'}
                                </Boton>
                            </div>
                        </form>
                        {aviso && (
                            <p
                                role="alert"
                                className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[15px] leading-5 font-medium text-red-800"
                            >
                                {aviso}
                            </p>
                        )}
                        {camara && <Camara onLeer={leer} />}
                    </Tarjeta>

                    {pallet && (
                        <div ref={ficha}>
                            <Tarjeta>
                                <TarjetaTitulo
                                    titulo={
                                        <span className="flex items-center gap-3">
                                            {producto && (
                                                <Chip
                                                    codigo={etiquetaProducto(
                                                        producto,
                                                    )}
                                                    categoria={
                                                        producto.categoria
                                                    }
                                                />
                                            )}
                                            {producto?.nombre} · pallet{' '}
                                            {pallet.codigo}
                                        </span>
                                    }
                                    acciones={<Estado pallet={pallet} />}
                                />
                                <div className="space-y-5 border-t border-linea-suave px-4 py-5 sm:px-6">
                                    <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-[14px] leading-[18px] sm:grid-cols-3">
                                        {[
                                            [
                                                'Armado',
                                                `${fechaLarga(pallet.armado)}, ${hora(pallet.armado)} hs`,
                                            ],
                                            ['Código de día', pallet.dia],
                                            [
                                                'Turno',
                                                sistema.turnos[
                                                    pallet.turno ?? ''
                                                ] ?? '—',
                                            ],
                                            ['Armó', pallet.armado_por ?? '—'],
                                            [
                                                'Cargó',
                                                pallet.cargado_por ?? '—',
                                            ],
                                            sistema.multiDeposito && [
                                                'Depósito',
                                                pallet.deposito,
                                            ],
                                            pallet.vence && [
                                                'Vence',
                                                fecha(pallet.vence),
                                            ],
                                            [
                                                'Queda en el pallet',
                                                `${enTexto(pallet.restante, producto)} de ${enTexto(pallet.cajones, producto)}`,
                                            ],
                                        ]
                                            .filter((x) => Array.isArray(x))
                                            .map(([k, v]) => (
                                                <div key={k}>
                                                    <dt className="text-tinta-2">
                                                        {k}
                                                    </dt>
                                                    <dd className="mt-0.5 font-semibold text-tinta">
                                                        {v}
                                                    </dd>
                                                </div>
                                            ))}
                                    </dl>
                                    {pallet.salidas.length > 0 && (
                                        <ul className="space-y-2">
                                            {pallet.salidas.map((s) => (
                                                <li
                                                    key={s.id}
                                                    className="flex items-center justify-between gap-3 rounded-lg bg-gris-menu px-4 py-3 text-[14px] leading-5"
                                                >
                                                    <span>
                                                        <b>
                                                            {enTexto(
                                                                s.cajones,
                                                                producto,
                                                            )}
                                                        </b>{' '}
                                                        → {destino(s)}
                                                        <span className="block text-[12px] leading-4 text-tinta-2">
                                                            {fecha(
                                                                s.fecha,
                                                            )}{' '}
                                                            {hora(s.fecha)} hs ·{' '}
                                                            {s.usuario ??
                                                                'Sistema'}
                                                        </span>
                                                    </span>
                                                    {s.abierto &&
                                                        (s.pedido
                                                            ? puedeSumar
                                                            : puedeSacar) && (
                                                            <Boton
                                                                variante="peligro"
                                                                onClick={() =>
                                                                    setQuitar({
                                                                        id: s.id,
                                                                        codigo: pallet.codigo,
                                                                    })
                                                                }
                                                            >
                                                                Deshacer
                                                            </Boton>
                                                        )}
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                    {pallet.restante > 0 &&
                                        puedeSumar &&
                                        (pedido ? (
                                            <SumarAlPedido
                                                key={`${pallet.codigo}-${pedido.id}`}
                                                pallet={pallet}
                                                pedido={pedido.id}
                                                pendiente={pendiente}
                                                producto={producto}
                                            />
                                        ) : (
                                            <p className="text-[14px] leading-5 text-grafito">
                                                Para sumarlo a un pedido,
                                                elegilo arriba.
                                            </p>
                                        ))}
                                    {pallet.restante > 0 && puedeSacar && (
                                        <Boton
                                            variante="secundario"
                                            icono="stock"
                                            onClick={() => setSacar(true)}
                                        >
                                            Sacar del stock general
                                        </Boton>
                                    )}
                                </div>
                            </Tarjeta>
                        </div>
                    )}

                    {pallet && pallet.lote.length > 1 && (
                        <Tarjeta>
                            <TarjetaTitulo
                                titulo="Todo el lote"
                                bajada={`Los ${pallet.lote.length} pallets de ${producto?.nombre ?? 'este producto'} que se armaron ese día.`}
                            />
                            <Tabla>
                                <thead>
                                    <tr>
                                        <Th>Pallet</Th>
                                        <Th>Armado</Th>
                                        <Th>Armó</Th>
                                        <Th>Estado</Th>
                                        <Th>A dónde fue</Th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {pallet.lote.map((l) => (
                                        <tr key={l.codigo}>
                                            <Td className="font-semibold whitespace-nowrap">
                                                <Link
                                                    href={escaneo.index.url(
                                                        {},
                                                        {
                                                            query: {
                                                                codigo: l.codigo,
                                                                pedido: pedido?.id,
                                                            },
                                                        },
                                                    )}
                                                    preserveScroll
                                                    className={cn(
                                                        l.codigo ===
                                                            pallet.codigo
                                                            ? 'text-tinta'
                                                            : 'text-verde hover:underline',
                                                    )}
                                                >
                                                    {l.codigo}
                                                </Link>
                                            </Td>
                                            <Td className="whitespace-nowrap">
                                                {hora(l.armado)} hs
                                            </Td>
                                            <Td className="min-w-[120px]">
                                                {l.armado_por ?? '—'}
                                            </Td>
                                            <Td>
                                                <Estado pallet={l} />
                                            </Td>
                                            <Td className="min-w-[260px] text-grafito">
                                                {l.salidas
                                                    .map(destino)
                                                    .join(' / ') || '—'}
                                            </Td>
                                        </tr>
                                    ))}
                                </tbody>
                            </Tabla>
                        </Tarjeta>
                    )}
                </div>

                {pedido && (
                    <Tarjeta>
                        <TarjetaTitulo
                            titulo={`Pedido ${numeroPedido(pedido.id)}`}
                            bajada={pedido.cliente}
                            acciones={
                                <Boton
                                    variante="secundario"
                                    icono="pedidos"
                                    href={pedidos.edit.url({
                                        pedido: pedido.id,
                                    })}
                                >
                                    Ver pedido
                                </Boton>
                            }
                        />
                        <ul className="border-t border-linea-suave">
                            {pedido.lineas.map((l) => {
                                const p = porId.get(l.producto_id);
                                const listo = l.escaneado >= l.cajones;

                                return (
                                    <li
                                        key={l.producto_id}
                                        className="flex items-center gap-3 border-b border-linea-suave px-4 py-3 text-[14px] leading-5 sm:px-6"
                                    >
                                        {p && (
                                            <Chip
                                                codigo={etiquetaProducto(p)}
                                                categoria={p.categoria}
                                            />
                                        )}
                                        <span className="min-w-0 flex-1">
                                            <b className="block">{p?.nombre}</b>
                                            <span className="text-tinta-2">
                                                {p && !p.cajones_por_pallet
                                                    ? `${enTexto(l.cajones, p)} · no va en pallet, se arma a mano`
                                                    : listo
                                                      ? `Completo: ${enTexto(l.cajones, p)}`
                                                      : `Escaneado ${enTexto(l.escaneado, p)} de ${enTexto(l.cajones, p)}`}
                                            </span>
                                        </span>
                                        {listo && (
                                            <Icono
                                                nombre="check"
                                                size={20}
                                                className="shrink-0 text-verde"
                                            />
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                        <div className="px-4 py-4 sm:px-6">
                            <h3 className="text-[14px] leading-5 font-semibold text-tinta">
                                Pallets escaneados ({pedido.pallets.length})
                            </h3>
                            <ul className="mt-2 space-y-1">
                                {pedido.pallets.map((s) => (
                                    <li
                                        key={s.id}
                                        className="flex items-center justify-between gap-3 text-[14px] leading-5"
                                    >
                                        <span>
                                            <b>{s.codigo}</b> ·{' '}
                                            {porId.get(s.producto_id)?.nombre} ·{' '}
                                            {enTexto(
                                                s.cajones,
                                                porId.get(s.producto_id),
                                            )}
                                        </span>
                                        {puedeSumar && (
                                            <BotonIcono
                                                icono="papelera"
                                                label={`Quitar el pallet ${s.codigo}`}
                                                onClick={() => setQuitar(s)}
                                            />
                                        )}
                                    </li>
                                ))}
                                {!pedido.pallets.length && (
                                    <li className="text-[13px] leading-[17px] text-tinta-2">
                                        Todavía ninguno: escaneá el primero.
                                    </li>
                                )}
                            </ul>
                        </div>
                    </Tarjeta>
                )}
            </div>

            {sacar && pallet && (
                <SacarDelStock
                    pallet={pallet}
                    unidad={unidad}
                    onCerrar={() => setSacar(false)}
                />
            )}
            {quitar && (
                <Confirmar
                    abierto
                    onCerrar={() => setQuitar(null)}
                    titulo={`Quitar el pallet ${quitar.codigo}`}
                    texto="El pallet vuelve a figurar en el depósito. Si había agregado cantidad al pedido, esa cantidad se resta."
                    accion={escaneo.destroy({ salida: quitar.id })}
                    confirmar="Quitar"
                />
            )}
        </>
    );
}
