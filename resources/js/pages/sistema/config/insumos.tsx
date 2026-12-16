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
    /** Por producto: cuánto lleva por pallet, en la unidad del insumo (vacío: no se descuenta solo). */
    consumos: Record<string, number | null>;
    activo: boolean;
    /** Encendido: al cargar producto terminado se descuenta solo lo que lleva por pallet. */
    descuento_automatico: boolean;
};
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
        consumos: { ...i.consumos },
        activo: i.activo,
        descuento_automatico: i.descuento_automatico,
    };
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
    // Recyclamen avisa cuando un insumo queda bajo; los dos sistemas lo asocian a los productos en los que se usa.
    const sistema = useSistema();
    const completo = sistema.medidas.length > 0;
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
                  consumos: {} as Record<string, number | null>,
                  activo: true,
                  descuento_automatico: false,
              },
    );
    const errores = errors as Record<string, string | undefined>;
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
                </>
            )}
            <Campo label="Producto terminado asociado" error={errors.productos}>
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
            {/* div y no Campo: Campo es un <label> y el interruptor es un botón. */}
            <div>
                <span className="mb-2 block text-[14px] leading-[19px] font-medium text-tinta">
                    Descuento automático
                </span>
                <Interruptor
                    activo={data.descuento_automatico}
                    onChange={(v) => setData('descuento_automatico', v)}
                    label="Descontar al cargar la producción"
                />
                {data.descuento_automatico &&
                    productos
                        .filter((p) => data.productos.includes(p.id))
                        .map((p) => (
                            // Cada fila lleva el nombre del producto en el input.
                            <span
                                key={p.id}
                                className="mt-3 flex items-center justify-between gap-3 text-[13px] leading-4 text-grafito"
                            >
                                <span>
                                    {p.nombre}: {data.unidad} por pallet
                                </span>
                                <input
                                    type="number"
                                    min={0}
                                    step="any"
                                    value={data.consumos[p.id] ?? ''}
                                    onChange={(e) =>
                                        setData('consumos', {
                                            ...data.consumos,
                                            [p.id]:
                                                e.target.value === ''
                                                    ? null
                                                    : Number(e.target.value),
                                        })
                                    }
                                    placeholder="No descuenta"
                                    aria-label={`${p.nombre}: ${data.unidad} por pallet`}
                                    aria-invalid={!!errores[`consumos.${p.id}`]}
                                    className={cn(
                                        INPUT,
                                        'w-36',
                                        errores[`consumos.${p.id}`] &&
                                            'border-red-600',
                                    )}
                                />
                            </span>
                        ))}
                <span className="mt-1.5 block text-[12px] leading-4 text-tinta-2">
                    Encendido, al cargar producto terminado se descuenta solo lo
                    que lleva por pallet cada producto marcado. Apagado, el
                    insumo se descuenta a mano.
                </span>
            </div>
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
                                        {i.nombre}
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
