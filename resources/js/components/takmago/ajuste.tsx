import { useForm } from '@inertiajs/react';
import {
    Campo,
    Chip,
    INPUT,
    Tabla,
    Td,
    Th,
    Ventana,
} from '@/components/takmago/ui';
import { cantidadInsumo, texto, useSistema } from '@/lib/sistema';
import type { Sistema } from '@/lib/sistema';
import type { Producto } from '@/lib/takmago';
import { etiquetaProducto, fecha, hora } from '@/lib/takmago';
import { cn } from '@/lib/utils';

/** Un ajuste manual de stock (App\Support\Ajustes). */
export type Ajuste = {
    clave: string;
    fecha: string;
    tipo: 'producto' | 'insumo';
    /** El mismo para todos los ajustes de un producto o insumo. */
    articulo: string;
    codigo: string;
    nombre: string;
    producto: Pick<
        Producto,
        | 'codigo'
        | 'categoria'
        | 'medida'
        | 'cajones_por_pallet'
        | 'maples_por_cajon'
    > | null;
    unidad: string | null;
    deposito: string;
    lote: string | null;
    /** null en los anteriores al 27/12/2026, que no lo guardaban. */
    antes: number | null;
    cambio: number;
    motivo: string | null;
    /** null: lo hizo el sistema. */
    usuario: string | null;
};

function enTexto(s: Sistema, a: Ajuste, n: number) {
    return a.unidad
        ? cantidadInsumo(n, a.unidad)
        : texto(s, n, a.producto ?? undefined, { pallets: true });
}

/** "+3 cajones" o "−1 pallet y 2 cajones". */
export function diferencia(s: Sistema, a: Ajuste, n: number) {
    return `${n < 0 ? '−' : '+'}${enTexto(s, a, Math.abs(n))}`;
}

/** Sigla del artículo (con su color si es un producto) y su nombre. */
export function Articulo({
    ajuste,
    detalle,
}: {
    ajuste: Ajuste;
    detalle: string;
}) {
    return (
        <span className="flex items-center gap-3">
            {ajuste.producto ? (
                <Chip
                    codigo={etiquetaProducto(ajuste.producto)}
                    categoria={ajuste.producto.categoria}
                />
            ) : (
                <span className="inline-flex h-9 min-w-11 shrink-0 items-center justify-center rounded-lg bg-gris px-1 text-[13px] leading-[17px] font-bold text-grafito">
                    {ajuste.codigo}
                </span>
            )}
            <span className="min-w-0">
                <span className="block font-semibold">{ajuste.nombre}</span>
                <span className="mt-0.5 block text-[12px] leading-4 text-tinta-2">
                    {detalle}
                </span>
            </span>
        </span>
    );
}

/** Trazabilidad de los ajustes: cuándo, qué, de cuánto a cuánto, por qué y quién. */
export function TablaAjustes({ ajustes }: { ajustes: Ajuste[] }) {
    const sistema = useSistema();

    return (
        <Tabla>
            <thead>
                <tr>
                    <Th className="w-[11%]">Cuándo</Th>
                    <Th className="w-[25%]">Artículo</Th>
                    <Th className="w-[22%]">De cuánto a cuánto</Th>
                    <Th className="w-[27%]">Por qué</Th>
                    <Th>Quién</Th>
                </tr>
            </thead>
            <tbody>
                {ajustes.map((a) => (
                    <tr key={a.clave}>
                        <Td>
                            <span className="block font-medium text-grafito">
                                {fecha(a.fecha)}
                            </span>
                            <span className="mt-0.5 block text-[12px] leading-4 text-tinta-2">
                                {hora(a.fecha)}
                            </span>
                        </Td>
                        <Td>
                            <Articulo
                                ajuste={a}
                                detalle={[
                                    a.tipo === 'insumo' ? 'Insumo' : 'Producto',
                                    sistema.multiDeposito && a.deposito,
                                    a.lote && `lote ${fecha(a.lote)}`,
                                ]
                                    .filter(Boolean)
                                    .join(' · ')}
                            />
                        </Td>
                        <Td>
                            <span
                                className={cn(
                                    'block font-semibold',
                                    a.cambio < 0
                                        ? 'text-red-700'
                                        : 'text-verde',
                                )}
                            >
                                {diferencia(sistema, a, a.cambio)}
                            </span>
                            {a.antes !== null && (
                                <span className="mt-0.5 block text-[12px] leading-4 text-tinta-2">
                                    de {enTexto(sistema, a, a.antes)} a{' '}
                                    {enTexto(sistema, a, a.antes + a.cambio)}
                                </span>
                            )}
                        </Td>
                        <Td className="break-words whitespace-normal text-grafito">
                            {a.motivo ?? (
                                <span className="text-tinta-3">
                                    Sin motivo cargado
                                </span>
                            )}
                        </Td>
                        <Td className="font-medium">
                            {a.usuario ?? 'Sistema'}
                        </Td>
                    </tr>
                ))}
                {!ajustes.length && (
                    <tr>
                        <Td
                            colSpan={5}
                            className="text-center text-[13px] text-tinta-2"
                        >
                            No hay ajustes manuales en estas fechas.
                        </Td>
                    </tr>
                )}
            </tbody>
        </Tabla>
    );
}

/** Último paso de "Editar stock": muestra de cuánto a cuánto cambia y pide el motivo, que queda en Ajustes de stock. */
export function VentanaAjuste({
    url,
    datos,
    nombre,
    cambios,
    onCerrar,
    onListo,
}: {
    url: string;
    /** Lo que se manda junto con el motivo. */
    datos: Record<
        string,
        number | { fecha: string | null; cajones: number }[] | undefined
    >;
    nombre: string;
    cambios: { lote?: string; antes: string; despues: string }[];
    onCerrar: () => void;
    onListo: () => void;
}) {
    const { data, setData, put, processing, errors, transform } = useForm({
        motivo: '',
    });
    // Los errores de la cantidad o del lote llegan con otra clave: se muestran acá igual.
    const error = Object.values(errors)[0];

    return (
        <Ventana
            abierto
            onCerrar={onCerrar}
            titulo="¿Por qué ajustás el stock?"
            bajada={`${nombre}. Queda registrado con tu nombre, la fecha y el motivo.`}
            guardar="Guardar ajuste"
            guardando={processing || !data.motivo.trim()}
            onGuardar={() => {
                transform((d) => ({ ...datos, ...d }));
                put(url, { preserveScroll: true, onSuccess: onListo });
            }}
        >
            <ul className="space-y-1.5 rounded-lg bg-gris-menu px-4 py-3 text-[14px] leading-5">
                {cambios.map((c) => (
                    <li key={c.lote ?? ''}>
                        {c.lote && (
                            <span className="text-tinta-2">{c.lote}: </span>
                        )}
                        de <b>{c.antes}</b> a <b>{c.despues}</b>
                    </li>
                ))}
            </ul>
            <Campo label="Motivo" error={error}>
                <textarea
                    value={data.motivo}
                    onChange={(e) => setData('motivo', e.target.value)}
                    maxLength={500}
                    rows={3}
                    autoFocus
                    placeholder="Ej.: se rompió un pallet al bajarlo del camión"
                    className={cn(INPUT, 'h-auto py-2.5')}
                />
            </Campo>
        </Ventana>
    );
}
