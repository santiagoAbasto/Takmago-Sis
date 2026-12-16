import { Head, useForm, usePage } from '@inertiajs/react';
import { Icono } from '@/components/takmago/icono';
import {
    Chip,
    Contador,
    Encabezado,
    SelectFiltro,
    Solapas,
    Tarjeta,
    TarjetaTitulo,
} from '@/components/takmago/ui';
import { cantidad, juntar, texto, useSistema } from '@/lib/sistema';
import type { Categoria, Producto, Turno } from '@/lib/takmago';
import { etiquetaProducto, fmt } from '@/lib/takmago';
import { cn } from '@/lib/utils';
import produccion from '@/routes/sistema/produccion';

type Props = {
    productos: Producto[];
    depositos: { id: number; nombre: string }[];
    defaults: { deposito_id: number | null; turno: Turno };
    historial: number;
};

/** Avícola agrupa por categoría; Recyclamen por medida del maple ("Maples R17"). */
const GRUPOS: { categoria: Categoria; label: string }[] = [
    { categoria: 'blanco', label: 'Blanco' },
    { categoria: 'color', label: 'Color' },
    { categoria: 'estuche', label: 'Estuche' },
    { categoria: 'descarte', label: 'Descarte' },
];

/** Tarjeta de producto del Figma: 207×62, borde gris; elegida, verde claro con borde verde de 2 px y tilde. */
function Ficha({
    producto,
    elegido,
    onClick,
}: {
    producto: Producto;
    elegido: boolean;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            aria-pressed={elegido}
            onClick={onClick}
            className={cn(
                'flex h-[62px] w-full cursor-pointer items-center gap-2.5 rounded-[10px] bg-white p-3 text-left transition-colors sm:w-[207px]',
                elegido
                    ? 'bg-verde-50 ring-2 ring-verde ring-inset'
                    : 'ring-1 ring-borde ring-inset hover:bg-cabecera',
            )}
        >
            <Chip
                codigo={etiquetaProducto(producto)}
                categoria={producto.categoria}
                className="min-w-10 text-[12px] leading-4"
            />
            <span className="line-clamp-2 min-w-0 flex-1 text-[14px] leading-[18px] font-semibold text-tinta">
                {producto.nombre}
            </span>
            {elegido && (
                <Icono
                    nombre="check"
                    size={18}
                    className="shrink-0 text-verde"
                />
            )}
        </button>
    );
}

export default function ProduccionCreate({
    productos,
    depositos,
    defaults,
    historial,
}: Props) {
    const { auth } = usePage().props;
    const sistema = useSistema();
    // Recyclamen cuenta en unidades: se cargan unidades sueltas y paquetes (bultos) y el servidor los suma.
    const porUnidad = sistema.unidades.cuenta === 'unidad';
    const { data, setData, post, processing, errors, reset } = useForm({
        producto_id: null as number | null,
        deposito_id: defaults.deposito_id ?? depositos[0]?.id ?? null,
        turno: defaults.turno,
        cajones: 0,
        pallets: 0,
        unidades: 0,
    });
    const grupos = porUnidad
        ? sistema.medidas.map((m) => ({
              label: `Maples ${m}`,
              lista: productos.filter((p) => p.medida === m),
          }))
        : GRUPOS.map((g) => ({
              label: g.label,
              lista: productos.filter((p) => p.categoria === g.categoria),
          }));
    const vacio = porUnidad
        ? !data.cajones && !data.unidades && !data.pallets
        : !data.cajones && !data.pallets;
    const bulto = sistema.unidades.bulto[1];
    const elegido = productos.find((p) => p.id === data.producto_id);
    // Los contadores se suman (1 pallet + 3 paquetes + 40 sueltas): el total muestra lo que se va a registrar.
    const total = elegido
        ? juntar(
              sistema,
              {
                  pallets: data.pallets,
                  bultos: data.cajones,
                  unidades: data.unidades,
              },
              elegido,
          )
        : 0;
    const totalEnCuenta = cantidad(
        sistema,
        sistema.unidades.cuenta === 'bulto' ? 'bulto' : 'unidad',
        total,
    );
    const totalPartido = texto(sistema, total, elegido, { pallets: true });
    const editable = auth.user.permisos.produccion === 'editar';

    const registrar = () => {
        post(produccion.store.url(), {
            preserveScroll: true,
            onSuccess: () =>
                reset('producto_id', 'cajones', 'pallets', 'unidades'),
        });
    };

    return (
        <>
            <Head title="Producto terminado" />
            <Encabezado
                titulo="Producto terminado"
                bajada="Registrá la producción de cada turno o consultá el historial de registros."
            />
            <Solapas
                items={[
                    {
                        label: 'Registro de producción',
                        href: produccion.create.url(),
                        activa: true,
                    },
                    {
                        label: 'Historial',
                        total: historial,
                        href: produccion.index.url(),
                        activa: false,
                    },
                ]}
            />

            <div className="mt-6 space-y-6">
                <Tarjeta className="space-y-5 p-4 sm:p-6">
                    <TarjetaTitulo
                        sinRelleno
                        titulo="1. Elegí el producto"
                        bajada="Tocá el producto que terminaste de armar."
                        acciones={
                            <>
                                {depositos.length > 1 && (
                                    <SelectFiltro
                                        etiqueta="Depósito"
                                        valor={String(data.deposito_id ?? '')}
                                        opciones={depositos.map((d) => ({
                                            valor: String(d.id),
                                            label: d.nombre,
                                        }))}
                                        onChange={(v) =>
                                            setData('deposito_id', Number(v))
                                        }
                                        className="sm:w-[220px]"
                                    />
                                )}
                                <SelectFiltro
                                    etiqueta="Turno"
                                    valor={data.turno}
                                    opciones={Object.entries(
                                        sistema.turnos,
                                    ).map(([valor, label]) => ({
                                        valor,
                                        label,
                                    }))}
                                    onChange={(v) =>
                                        setData('turno', v as Turno)
                                    }
                                    className="sm:w-[180px]"
                                />
                            </>
                        }
                    />
                    {grupos.map(({ label, lista }) => {
                        return (
                            lista.length > 0 && (
                                <div key={label}>
                                    <p className="mb-2.5 text-[11px] leading-[14px] font-semibold tracking-[0.04em] text-tinta-3 uppercase">
                                        {label}
                                    </p>
                                    <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:flex sm:flex-wrap">
                                        {lista.map((p) => (
                                            <Ficha
                                                key={p.id}
                                                producto={p}
                                                elegido={
                                                    p.id === data.producto_id
                                                }
                                                onClick={() =>
                                                    setData('producto_id', p.id)
                                                }
                                            />
                                        ))}
                                    </div>
                                </div>
                            )
                        );
                    })}
                    {(errors.producto_id || errors.deposito_id) && (
                        <p className="text-[13px] text-red-700">
                            {errors.producto_id ?? errors.deposito_id}
                        </p>
                    )}
                </Tarjeta>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    {porUnidad ? (
                        <>
                            <Tarjeta className="space-y-5 p-4 sm:p-6">
                                <TarjetaTitulo
                                    sinRelleno
                                    titulo="2. ¿Cuántas unidades armaste?"
                                    bajada={`Las sueltas que no completan un ${sistema.unidades.bulto[0]}. Se suman a lo demás.`}
                                />
                                <Contador
                                    valor={data.unidades}
                                    onChange={(v) => setData('unidades', v)}
                                    unidad="unidades"
                                    rapidos={[
                                        25,
                                        50,
                                        100,
                                        elegido?.maples_por_cajon ?? 125,
                                    ]}
                                />
                            </Tarjeta>
                            <Tarjeta className="space-y-5 p-4 sm:p-6">
                                <TarjetaTitulo
                                    sinRelleno
                                    titulo={`2. ¿Cuántos ${bulto} armaste?`}
                                    bajada="Los que no completan un pallet. Se suman a lo demás."
                                />
                                <Contador
                                    valor={data.cajones}
                                    onChange={(v) => setData('cajones', v)}
                                    unidad={bulto}
                                    rapidos={[1, 2, 5, 10]}
                                />
                            </Tarjeta>
                            <Tarjeta className="space-y-5 p-4 sm:p-6">
                                <TarjetaTitulo
                                    sinRelleno
                                    titulo="2. ¿Cuántos pallets armaste?"
                                    // El tamaño sale del producto (Configuración → Productos): hoy 28 paquetes de 125.
                                    bajada={
                                        elegido?.cajones_por_pallet &&
                                        elegido.maples_por_cajon
                                            ? `Cada pallet suma ${fmt(elegido.cajones_por_pallet * elegido.maples_por_cajon)} unidades (${elegido.cajones_por_pallet} ${bulto} de ${elegido.maples_por_cajon}).`
                                            : 'Elegí el producto: el pallet sale de sus medidas.'
                                    }
                                />
                                <Contador
                                    valor={data.pallets}
                                    onChange={(v) => setData('pallets', v)}
                                    unidad="pallets"
                                    rapidos={[1, 2, 5, 10]}
                                />
                            </Tarjeta>
                        </>
                    ) : (
                        <>
                            <Tarjeta className="space-y-5 p-4 sm:p-6">
                                <TarjetaTitulo
                                    sinRelleno
                                    titulo="2. ¿Cuántos cajones armaste?"
                                    bajada="Los que no completan un pallet. Se suman a los pallets."
                                />
                                <Contador
                                    valor={data.cajones}
                                    onChange={(v) => setData('cajones', v)}
                                    unidad="cajones"
                                    rapidos={[
                                        1,
                                        6,
                                        12,
                                        elegido?.cajones_por_pallet ?? 24,
                                    ]}
                                />
                            </Tarjeta>
                            <Tarjeta className="space-y-5 p-4 sm:p-6">
                                <TarjetaTitulo
                                    sinRelleno
                                    titulo="2. ¿Cuántos pallets armaste?"
                                    bajada="Pallets completos. Se suman a los cajones."
                                />
                                <Contador
                                    valor={data.pallets}
                                    onChange={(v) => setData('pallets', v)}
                                    unidad="pallets"
                                    rapidos={[1, 2, 5, 10]}
                                />
                            </Tarjeta>
                        </>
                    )}
                </div>
                {total > 0 && (
                    <p
                        aria-live="polite"
                        className="text-right text-[15px] leading-5 text-grafito"
                    >
                        Total a registrar:{' '}
                        <strong className="font-semibold text-tinta">
                            {totalEnCuenta}
                        </strong>
                        {totalPartido !== totalEnCuenta && ` (${totalPartido})`}
                    </p>
                )}
                {errors.cajones && (
                    <p className="text-[13px] text-red-700">{errors.cajones}</p>
                )}

                {editable && (
                    <div className="space-y-2.5">
                        <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row">
                            <button
                                type="button"
                                onClick={() =>
                                    reset(
                                        'producto_id',
                                        'cajones',
                                        'pallets',
                                        'unidades',
                                    )
                                }
                                className="h-12 w-full cursor-pointer rounded-lg border border-borde bg-white text-[13px] leading-[17px] font-medium text-grafito hover:bg-cabecera sm:w-40"
                            >
                                Cancelar
                            </button>
                            <button
                                type="button"
                                onClick={registrar}
                                disabled={
                                    processing || !data.producto_id || vacio
                                }
                                className="inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-verde text-[15px] leading-5 font-semibold text-white hover:bg-[#276f36] disabled:cursor-not-allowed disabled:opacity-50 sm:w-[280px]"
                            >
                                Registrar producción{' '}
                                <Icono nombre="flecha-derecha" size={18} />
                            </button>
                        </div>
                        <p className="text-right text-[12px] leading-4 text-tinta-3">
                            Al registrar, se suma a la lista de Producto
                            terminado con tu nombre, el turno, la fecha y la
                            hora.
                        </p>
                    </div>
                )}
            </div>
        </>
    );
}
