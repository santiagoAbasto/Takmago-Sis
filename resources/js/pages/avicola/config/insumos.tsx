import { Head, router, useForm, usePage } from '@inertiajs/react';
import { Fragment, useState } from 'react';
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
import { plural } from '@/lib/avicola';
import { cn } from '@/lib/utils';
import config from '@/routes/avicola/config';

type Insumo = {
    id: number;
    codigo: string;
    nombre: string;
    descripcion: string | null;
    categoria: string;
    unidad: string;
    activo: boolean;
};
type Props = { insumos: Insumo[]; categorias: string[]; unidades: string[] };

function datos(i: Insumo) {
    return {
        codigo: i.codigo,
        nombre: i.nombre,
        descripcion: i.descripcion ?? '',
        categoria: i.categoria,
        unidad: i.unidad,
        activo: i.activo,
    };
}

function Formulario({
    insumo,
    categorias,
    unidades,
    onCerrar,
}: {
    insumo: Insumo | null;
    categorias: string[];
    unidades: string[];
    onCerrar: () => void;
}) {
    const { data, setData, post, put, processing, errors } = useForm(
        insumo
            ? datos(insumo)
            : {
                  codigo: '',
                  nombre: '',
                  descripcion: '',
                  categoria: categorias[0] ?? '',
                  unidad: unidades[0] ?? '',
                  activo: true,
              },
    );
    const guardar = () =>
        insumo
            ? put(config.insumos.update.url(insumo.id), {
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
            <div className="grid grid-cols-[120px_1fr] gap-4">
                <Campo label="Código" error={errors.codigo}>
                    <input
                        value={data.codigo}
                        onChange={(e) =>
                            setData('codigo', e.target.value.toUpperCase())
                        }
                        maxLength={10}
                        className={cn(INPUT, 'uppercase')}
                        autoFocus
                    />
                </Campo>
                <Campo label="Nombre" error={errors.nombre}>
                    <input
                        value={data.nombre}
                        onChange={(e) => setData('nombre', e.target.value)}
                        className={INPUT}
                    />
                </Campo>
            </div>
            <Campo label="Descripción" error={errors.descripcion}>
                <input
                    value={data.descripcion}
                    onChange={(e) => setData('descripcion', e.target.value)}
                    className={INPUT}
                />
            </Campo>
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
        </Ventana>
    );
}

export default function Insumos({ insumos, categorias, unidades }: Props) {
    const { auth } = usePage().props;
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
                bajada={`${plural(insumos.length, 'insumo', 'insumos')} · ${plural(categorias.length, 'categoría', 'categorías')}`}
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
                        className="w-[240px]"
                    />
                </Herramientas>
                <Tabla>
                    <thead>
                        <tr>
                            <Th>Insumo</Th>
                            <Th>Categoría</Th>
                            <Th>Se cuenta en</Th>
                            <Th>Estado</Th>
                            <Th className="w-[90px]" />
                        </tr>
                    </thead>
                    <tbody>
                        {categorias.map((c) => {
                            const grupo = lista.filter(
                                (i) => i.categoria === c,
                            );

                            return (
                                grupo.length > 0 && (
                                    <Fragment key={c}>
                                        <tr className="h-8 border-b border-linea-suave bg-cabecera">
                                            <td
                                                colSpan={5}
                                                className="pl-4 text-[12px]"
                                            >
                                                <span className="font-semibold text-tinta">
                                                    {c}
                                                </span>
                                                <span className="ml-2 text-[11px] text-tinta-2">
                                                    {plural(
                                                        grupo.length,
                                                        'insumo',
                                                        'insumos',
                                                    )}
                                                </span>
                                            </td>
                                        </tr>
                                        {grupo.map((i) => (
                                            <tr
                                                key={i.id}
                                                className={cn(
                                                    'h-[52px]',
                                                    !i.activo &&
                                                        '[&>td>*]:opacity-50',
                                                )}
                                            >
                                                <Td className="py-2">
                                                    <span className="flex items-center gap-3">
                                                        <span className="inline-flex h-9 w-[52px] shrink-0 items-center justify-center rounded-lg bg-gris text-[11px] font-bold text-grafito">
                                                            {i.codigo}
                                                        </span>
                                                        <span className="min-w-0">
                                                            <span className="block font-semibold">
                                                                {i.nombre}
                                                            </span>
                                                            <span className="mt-0.5 block truncate text-[12px] leading-4 text-tinta-2">
                                                                {i.descripcion}
                                                            </span>
                                                        </span>
                                                    </span>
                                                </Td>
                                                <Td className="py-2 text-grafito">
                                                    {i.categoria}
                                                </Td>
                                                <Td className="py-2 text-grafito capitalize">
                                                    {i.unidad}
                                                </Td>
                                                <Td className="py-2">
                                                    <Interruptor
                                                        activo={i.activo}
                                                        disabled={!editable}
                                                        onChange={(activo) =>
                                                            router.put(
                                                                config.insumos.update.url(
                                                                    i.id,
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
                                                <Td className="py-2 pr-4 text-right whitespace-nowrap">
                                                    {editable && (
                                                        <span className="inline-flex items-center gap-4">
                                                            <BotonIcono
                                                                icono="editar"
                                                                label={`Editar ${i.nombre}`}
                                                                onClick={() =>
                                                                    setForm(i)
                                                                }
                                                                className={
                                                                    ACCION_FILA
                                                                }
                                                            />
                                                            <BotonIcono
                                                                icono="papelera"
                                                                label={`Eliminar ${i.nombre}`}
                                                                onClick={() =>
                                                                    setBorrar(i)
                                                                }
                                                                className={
                                                                    ACCION_FILA
                                                                }
                                                            />
                                                        </span>
                                                    )}
                                                </Td>
                                            </tr>
                                        ))}
                                    </Fragment>
                                )
                            );
                        })}
                        {!lista.length && (
                            <tr>
                                <Td
                                    colSpan={5}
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
                    onCerrar={() => setForm(null)}
                />
            )}
            {borrar && (
                <Confirmar
                    abierto
                    onCerrar={() => setBorrar(null)}
                    titulo={`¿Eliminar ${borrar.nombre}?`}
                    texto="Si ya tiene movimientos, queda dado de baja para conservar el historial."
                    accion={config.insumos.destroy(borrar.id)}
                />
            )}
        </>
    );
}
