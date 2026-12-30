import { Head, useForm, usePage } from '@inertiajs/react';
import { Icono } from '@/components/takmago/icono';
import {
    Boton,
    Chip,
    Contador,
    Encabezado,
    INPUT,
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
    const {
        props: { auth },
        flash: { etiquetas },
    } = usePage();
    const sistema = useSistema();
    // Se carga en pallets y bultos en los dos sistemas; Recyclamen guarda el total en unidades y las muestra como aclaración.
    const porUnidad = sistema.unidades.cuenta === 'unidad';
    const { data, setData, post, processing, errors, reset } = useForm({
        producto_id: null as number | null,
        deposito_id: defaults.deposito_id ?? depositos[0]?.id ?? null,
        turno: defaults.turno,
        cajones: 0,
        pallets: 0,
        armado_por: '',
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
    const vacio = !data.cajones && !data.pallets;
    const bulto = sistema.unidades.bulto[1];
    const elegido = productos.find((p) => p.id === data.producto_id);
    // Los contadores se suman (1 pallet + 3 paquetes): el total muestra lo que se va a registrar.
    const total = elegido
        ? juntar(
              sistema,
              { pallets: data.pallets, bultos: data.cajones },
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
            onSuccess: () => reset('producto_id', 'cajones', 'pallets'),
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
                    <Tarjeta className="space-y-5 p-4 sm:p-6">
                        <TarjetaTitulo
                            sinRelleno
                            titulo={`2. ¿Cuántos ${bulto} armaste?`}
                            bajada="Los que no completan un pallet. Se suman a los pallets."
                        />
                        <Contador
                            valor={data.cajones}
                            onChange={(v) => setData('cajones', v)}
                            unidad={bulto}
                            rapidos={
                                porUnidad
                                    ? [1, 2, 5, 10]
                                    : [
                                          1,
                                          6,
                                          12,
                                          elegido?.cajones_por_pallet ?? 24,
                                      ]
                            }
                        />
                    </Tarjeta>
                    <Tarjeta className="space-y-5 p-4 sm:p-6">
                        <TarjetaTitulo
                            sinRelleno
                            titulo="2. ¿Cuántos pallets armaste?"
                            // El tamaño sale del producto (Configuración → Productos): hoy 28 paquetes de 125.
                            bajada={
                                !porUnidad
                                    ? `Pallets completos. Se suman a los ${bulto}.`
                                    : elegido?.cajones_por_pallet &&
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
                </div>
                <Tarjeta className="space-y-5 p-4 sm:p-6">
                    <TarjetaTitulo
                        sinRelleno
                        titulo="3. ¿Quién armó el pallet?"
                        bajada="Sale en la etiqueta. Si fueron dos, poné los dos nombres."
                    />
                    <input
                        aria-label="Quién armó el pallet"
                        value={data.armado_por}
                        maxLength={60}
                        placeholder="Ej.: Juan y Pedro"
                        onChange={(e) => setData('armado_por', e.target.value)}
                        className={cn(INPUT, 'sm:max-w-[420px]')}
                    />
                    {errors.armado_por && (
                        <p className="text-[13px] text-red-700">
                            {errors.armado_por}
                        </p>
                    )}
                </Tarjeta>
                {etiquetas && (
                    <div
                        role="status"
                        className="flex flex-col gap-3 rounded-[10px] bg-verde-50 p-4 ring-1 ring-verde ring-inset sm:flex-row sm:items-center sm:justify-between"
                    >
                        <p className="text-[15px] leading-5 text-tinta">
                            {etiquetas.pallets === 1
                                ? 'Quedó registrado 1 pallet. Imprimí su etiqueta y pegala.'
                                : `Quedaron registrados ${fmt(etiquetas.pallets)} pallets. Imprimí las etiquetas y pegá una en cada uno.`}
                        </p>
                        <Boton
                            icono="imprimir"
                            onClick={() =>
                                window.open(
                                    produccion.etiquetas.url({
                                        movimiento: etiquetas.movimiento,
                                    }),
                                    '_blank',
                                )
                            }
                        >
                            {etiquetas.pallets === 1
                                ? 'Imprimir etiqueta'
                                : `Imprimir ${fmt(etiquetas.pallets)} etiquetas`}
                        </Boton>
                    </div>
                )}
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
                                    reset('producto_id', 'cajones', 'pallets')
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
