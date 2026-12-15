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
    SelectFiltro,
    Tabla,
    Tarjeta,
    Td,
    Th,
    Ventana,
    useAltaDesdeUrl,
} from '@/components/takmago/ui';
import { useSistema } from '@/lib/sistema';
import type { Producto } from '@/lib/takmago';
import { plural } from '@/lib/takmago';
import { cn } from '@/lib/utils';
import config from '@/routes/sistema/config';

type Insumo = {
    id: number;
    codigo: string;
    nombre: string;
    descripcion: string | null;
    categoria: string;
    unidad: string;
    stock_minimo: number | null;
    /** Producto terminado en el que se usa (vacío: en todos). */
    productos: number[];
    /** Se descuenta solo (Recyclamen al cargar la producción, Avícola al cargar el pedido). */
    descuento_automatico: boolean;
    /** Cuánto lleva cada cajón o paquete de cada producto. Un producto sin fila no lo descuenta. */
    consumos: Consumo[];
    activo: boolean;
};
type Consumo = { producto_id: number; cantidad: number | null };
type Props = {
    insumos: Insumo[];
    categorias: string[];
    unidades: string[];
    productos: Producto[];
};

/** Lo que se ve de los productos asociados: "Todos", la medida entera ("R17") o cada producto. */
function asociados(ids: number[], productos: Producto[]) {
    if (!ids.length) {
        return ['Todos'];
    }

    const elegidos = new Set(ids);
    const etiquetas: string[] = [];
    const cubiertos = new Set<number>();
    const medidas = [
        ...new Set(productos.map((p) => p.medida).filter(Boolean)),
    ] as string[];

    for (const m of medidas) {
        const deLaMedida = productos.filter((p) => p.medida === m);

        if (deLaMedida.length && deLaMedida.every((p) => elegidos.has(p.id))) {
            etiquetas.push(m);
            deLaMedida.forEach((p) => cubiertos.add(p.id));
        }
    }

    for (const p of productos) {
        if (elegidos.has(p.id) && !cubiertos.has(p.id)) {
            etiquetas.push(p.nombre);
        }
    }

    return etiquetas;
}

function Pastilla({ children }: { children: string }) {
    return (
        <span className="inline-flex h-6 items-center rounded-full bg-gris px-2.5 text-[12px] leading-4 font-medium whitespace-nowrap text-grafito">
            {children}
        </span>
    );
}

function datos(i: Insumo) {
    return {
        codigo: i.codigo,
        nombre: i.nombre,
        descripcion: i.descripcion ?? '',
        categoria: i.categoria,
        unidad: i.unidad,
        stock_minimo: i.stock_minimo,
        productos: i.productos,
        descuento_automatico: i.descuento_automatico,
        consumos: i.consumos,
        activo: i.activo,
    };
}

/**
 * Descuento automático del insumo (opcional): se prende y se carga cuánto lleva cada cajón o paquete de cada
 * producto. Se listan los productos asociados o, sin asociados, todos. Vacío: ese producto no lo descuenta.
 */
function ConsumoAutomatico({
    activo,
    consumos,
    unidad,
    productos,
    errores,
    onActivo,
    onConsumos,
}: {
    activo: boolean;
    consumos: Consumo[];
    unidad: string;
    productos: Producto[];
    errores: Partial<Record<string, string>>;
    onActivo: (v: boolean) => void;
    onConsumos: (c: Consumo[]) => void;
}) {
    const sistema = useSistema();
    const bulto = sistema.unidades.bulto[0];
    const cantidadDe = (id: number) =>
        consumos.find((c) => c.producto_id === id)?.cantidad ?? null;
    const cambiar = (id: number, cantidad: number | null) =>
        onConsumos([
            ...consumos.filter((c) => c.producto_id !== id),
            ...(cantidad === null ? [] : [{ producto_id: id, cantidad }]),
        ]);
    const error = Object.entries(errores).find(([k]) =>
        k.startsWith('consumos'),
    )?.[1];

    return (
        <Campo label="Descuento automático" error={error}>
            <Interruptor
                activo={activo}
                onChange={onActivo}
                label={`Descontar solo al cargar ${sistema.descuentaInsumosAl === 'produccion' ? 'la producción' : 'el pedido'}`}
            />
            <span className="mt-1.5 block text-[12px] leading-4 text-tinta-2">
                Opcional. Cargá cuántos {unidad} lleva cada {bulto} de cada
                producto; si lo dejás vacío, ese producto no lo descuenta.
            </span>
            {activo && (
                <span className="mt-3 block max-h-[260px] divide-y divide-linea overflow-y-auto rounded-lg border border-linea">
                    {productos.map((p) => (
                        <label
                            key={p.id}
                            className="flex items-center justify-between gap-3 px-3 py-2 text-[13px] leading-4"
                        >
                            <span className="font-medium text-tinta">
                                {p.nombre}
                            </span>
                            <span className="flex items-center gap-2 text-tinta-2">
                                <input
                                    type="number"
                                    min={0}
                                    step="any"
                                    aria-label={`${unidad} por ${bulto} de ${p.nombre}`}
                                    value={cantidadDe(p.id) ?? ''}
                                    onChange={(e) =>
                                        cambiar(
                                            p.id,
                                            e.target.value === ''
                                                ? null
                                                : Number(e.target.value),
                                        )
                                    }
                                    placeholder="No usa"
                                    className="h-8 w-24 rounded-md border border-borde bg-white px-2 text-right text-[13px] text-tinta outline-none focus:border-verde"
                                />
                                <span className="w-[120px] whitespace-nowrap">
                                    {unidad} por {bulto}
                                </span>
                            </span>
                        </label>
                    ))}
                </span>
            )}
        </Campo>
    );
}

function Formulario({
    insumo,
    categorias,
    unidades,
    productos,
    onCerrar,
}: {
    insumo: Insumo | null;
    categorias: string[];
    unidades: string[];
    productos: Producto[];
    onCerrar: () => void;
}) {
    // Recyclamen avisa cuando un insumo queda bajo y lo asocia a los maples en los que se usa.
    const completo = useSistema().medidas.length > 0;
    const { data, setData, post, put, processing, errors } = useForm(
        insumo
            ? datos(insumo)
            : {
                  codigo: '',
                  nombre: '',
                  descripcion: '',
                  categoria: categorias[0] ?? '',
                  unidad: unidades[0] ?? '',
                  stock_minimo: null as number | null,
                  productos: [] as number[],
                  descuento_automatico: false,
                  consumos: [] as Consumo[],
                  activo: true,
              },
    );
    const guardar = () =>
        insumo
            ? put(config.insumos.update.url({ insumo: insumo.id }), {
                  preserveScroll: true,
                  onSuccess: onCerrar,
              })
            : post(config.insumos.store.url(), { onSuccess: onCerrar });

    return (
        <Ventana
            abierto
            onCerrar={onCerrar}
            titulo={insumo ? 'Editar insumo' : 'Nuevo insumo'}
            onGuardar={guardar}
            guardando={processing}
            guardar={insumo ? 'Guardar cambios' : 'Crear insumo'}
        >
            {/* El alta pide solo el nombre: el código lo arma el servidor a partir de él. Código y
                descripción se pueden cambiar después, al editar. */}
            {insumo ? (
                <>
                    <div className="grid grid-cols-[120px_1fr] gap-4">
                        <Campo label="Código" error={errors.codigo}>
                            <input
                                value={data.codigo}
                                onChange={(e) =>
                                    setData(
                                        'codigo',
                                        e.target.value.toUpperCase(),
                                    )
                                }
                                maxLength={10}
                                className={cn(INPUT, 'uppercase')}
                            />
                        </Campo>
                        <Campo label="Nombre" error={errors.nombre}>
                            <input
                                value={data.nombre}
                                onChange={(e) =>
                                    setData('nombre', e.target.value)
                                }
                                className={INPUT}
                                autoFocus
                            />
                        </Campo>
                    </div>
                    <Campo label="Descripción" error={errors.descripcion}>
                        <input
                            value={data.descripcion}
                            onChange={(e) =>
                                setData('descripcion', e.target.value)
                            }
                            className={INPUT}
                        />
                    </Campo>
                </>
            ) : (
                <Campo label="Nombre" error={errors.nombre ?? errors.codigo}>
                    <input
                        value={data.nombre}
                        onChange={(e) => setData('nombre', e.target.value)}
                        placeholder="Ej.: Tinta violeta"
                        className={INPUT}
                        autoFocus
                    />
                </Campo>
            )}
            <div className="grid grid-cols-2 gap-4">
                <Campo label="Categoría" error={errors.categoria}>
                    <Lista
                        value={data.categoria}
                        onChange={(e) => setData('categoria', e.target.value)}
                    >
                        {categorias.map((c) => (
                            <option key={c}>{c}</option>
                        ))}
                    </Lista>
                </Campo>
                <Campo label="Se cuenta en" error={errors.unidad}>
                    <Lista
                        value={data.unidad}
                        onChange={(e) => setData('unidad', e.target.value)}
                    >
                        {unidades.map((u) => (
                            <option key={u}>{u}</option>
                        ))}
                    </Lista>
                </Campo>
            </div>
            {completo && (
                <>
                    <Campo label="Stock mínimo" error={errors.stock_minimo}>
                        <input
                            type="number"
                            min={0}
                            step="0.25"
                            value={data.stock_minimo ?? ''}
                            onChange={(e) =>
                                setData(
                                    'stock_minimo',
                                    e.target.value === ''
                                        ? null
                                        : Number(e.target.value),
                                )
                            }
                            placeholder="Sin aviso"
                            className={INPUT}
                        />
                        <span className="mt-1.5 block text-[12px] leading-4 text-tinta-2">
                            Debajo de esta cantidad el dashboard avisa que queda
                            poco.
                        </span>
                    </Campo>
                    <Campo
                        label="Producto terminado asociado"
                        error={errors.productos}
                    >
                        <span className="flex flex-wrap gap-2">
                            {productos.map((p) => {
                                const marcado = data.productos.includes(p.id);

                                return (
                                    <button
                                        key={p.id}
                                        type="button"
                                        aria-pressed={marcado}
                                        onClick={() =>
                                            setData(
                                                'productos',
                                                marcado
                                                    ? data.productos.filter(
                                                          (id) => id !== p.id,
                                                      )
                                                    : [...data.productos, p.id],
                                            )
                                        }
                                        className={cn(
                                            'h-8 cursor-pointer rounded-full border px-3 text-[13px] leading-4 font-medium transition-colors',
                                            marcado
                                                ? 'border-verde bg-verde-50 text-verde-texto'
                                                : 'border-borde bg-white text-grafito hover:bg-gris-menu',
                                        )}
                                    >
                                        {p.nombre}
                                    </button>
                                );
                            })}
                        </span>
                        <span className="mt-1.5 block text-[12px] leading-4 text-tinta-2">
                            Sin marcar ninguno: se usa en todos los productos.
                        </span>
                    </Campo>
                </>
            )}
            <ConsumoAutomatico
                activo={data.descuento_automatico}
                consumos={data.consumos}
                unidad={data.unidad}
                productos={
                    data.productos.length
                        ? productos.filter((p) => data.productos.includes(p.id))
                        : productos
                }
                errores={errors}
                onActivo={(v) => setData('descuento_automatico', v)}
                onConsumos={(c) => setData('consumos', c)}
            />
        </Ventana>
    );
}

export default function Insumos({
    insumos,
    categorias,
    unidades,
    productos,
}: Props) {
    const { auth } = usePage().props;
    // Recyclamen muestra en qué producto terminado se usa cada insumo en lugar de la unidad y el estado.
    const conProductos = useSistema().medidas.length > 0;
    const enUso = new Set(insumos.map((i) => i.categoria)).size;
    const editable = auth.user.permisos.insumos === 'editar';
    const [q, setQ] = useState('');
    const [categoria, setCategoria] = useState('');
    const [form, setForm] = useState<Insumo | 'nuevo' | null>(null);
    const [borrar, setBorrar] = useState<Insumo | null>(null);
    useAltaDesdeUrl(editable, () => setForm('nuevo'));
    const lista = insumos.filter(
        (i) =>
            (!categoria || i.categoria === categoria) &&
            (!q ||
                `${i.codigo} ${i.nombre}`
                    .toLowerCase()
                    .includes(q.toLowerCase())),
    );

    return (
        <>
            <Head title="Insumos" />
            <Encabezado
                migas={[
                    { label: 'Configuración', href: config.index.url() },
                    { label: 'Insumos' },
                ]}
                volver={config.index.url()}
                titulo="Insumos"
                bajada={`${plural(insumos.length, 'insumo', 'insumos')} · ${plural(conProductos ? enUso : categorias.length, 'categoría', 'categorías')}`}
                acciones={
                    editable && (
                        <Boton icono="plus" onClick={() => setForm('nuevo')}>
                            Nuevo insumo
                        </Boton>
                    )
                }
            />

            <Tarjeta className="mt-6">
                <Herramientas>
                    <Buscador
                        className={conProductos ? 'sm:w-[350px]' : undefined}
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
                        className={conProductos ? 'sm:w-[200px]' : undefined}
                    />
                </Herramientas>
                <Tabla>
                    <thead>
                        <tr>
                            <Th className="w-[28.6%]">Insumo</Th>
                            <Th className="w-[33.37%]">Categoría</Th>
                            {conProductos ? (
                                <Th>Producto terminado asociado</Th>
                            ) : (
                                <>
                                    <Th className="w-[14.3%]">Se cuenta en</Th>
                                    <Th className="w-[14.3%]">Estado</Th>
                                </>
                            )}
                            <Th />
                        </tr>
                    </thead>
                    <tbody>
                        {categorias
                            .flatMap((c) =>
                                lista.filter((i) => i.categoria === c),
                            )
                            .map((i) => (
                                <tr
                                    key={i.id}
                                    className={cn(
                                        !i.activo && '[&>td>*]:opacity-50',
                                    )}
                                >
                                    <Td className="font-semibold">
                                        <span className="inline-flex flex-wrap items-center gap-2">
                                            {i.nombre}
                                            {i.descuento_automatico &&
                                                i.consumos.length > 0 && (
                                                    <span
                                                        title="Se descuenta solo"
                                                        className="inline-flex h-5 items-center rounded-full bg-verde-50 px-2 text-[11px] leading-4 font-semibold text-verde-texto"
                                                    >
                                                        Automático
                                                    </span>
                                                )}
                                        </span>
                                    </Td>
                                    <Td className="pr-4">
                                        <Pastilla>{i.categoria}</Pastilla>
                                    </Td>
                                    {conProductos && (
                                        <Td className="pr-4">
                                            <span className="flex flex-wrap gap-2">
                                                {asociados(
                                                    i.productos,
                                                    productos,
                                                ).map((e) => (
                                                    <Pastilla key={e}>
                                                        {e}
                                                    </Pastilla>
                                                ))}
                                            </span>
                                        </Td>
                                    )}
                                    {!conProductos && (
                                        <Td className="pr-4 text-grafito capitalize">
                                            {i.unidad}
                                        </Td>
                                    )}
                                    {!conProductos && (
                                        <Td>
                                            <Interruptor
                                                activo={i.activo}
                                                disabled={!editable}
                                                onChange={(activo) =>
                                                    router.put(
                                                        config.insumos.update.url(
                                                            { insumo: i.id },
                                                        ),
                                                        {
                                                            ...datos(i),
                                                            activo,
                                                        },
                                                        {
                                                            preserveScroll: true,
                                                        },
                                                    )
                                                }
                                            />
                                        </Td>
                                    )}
                                    <Td className="pr-4 text-right whitespace-nowrap">
                                        {editable && (
                                            <span className="inline-flex items-center gap-4">
                                                <BotonIcono
                                                    icono="editar"
                                                    label={`Editar ${i.nombre}`}
                                                    onClick={() => setForm(i)}
                                                    className={ACCION_FILA}
                                                />
                                                <BotonIcono
                                                    icono="papelera"
                                                    label={`Eliminar ${i.nombre}`}
                                                    onClick={() => setBorrar(i)}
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
                                    colSpan={conProductos ? 4 : 5}
                                    className="text-center text-[13px] text-tinta-2"
                                >
                                    No hay insumos con esa búsqueda.
                                </Td>
                            </tr>
                        )}
                    </tbody>
                </Tabla>
                <Pie
                    izquierda={`Mostrando ${plural(lista.length, 'insumo', 'insumos')}`}
                />
            </Tarjeta>

            {form && (
                <Formulario
                    insumo={form === 'nuevo' ? null : form}
                    categorias={categorias}
                    unidades={unidades}
                    productos={productos}
                    onCerrar={() => setForm(null)}
                />
            )}
            {borrar && (
                <Confirmar
                    abierto
                    onCerrar={() => setBorrar(null)}
                    titulo={`¿Eliminar ${borrar.nombre}?`}
                    texto="Si ya tiene movimientos, queda dado de baja para conservar el historial."
                    accion={config.insumos.destroy({ insumo: borrar.id })}
                />
            )}
        </>
    );
}
