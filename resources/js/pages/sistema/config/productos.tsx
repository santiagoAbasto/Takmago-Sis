import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useState } from 'react';
import {
    ACCION_FILA,
    Boton,
    BotonIcono,
    Buscador,
    Campo,
    Chip,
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
import type { Sistema } from '@/lib/sistema';
import type { Categoria, Producto } from '@/lib/takmago';
import { etiquetaProducto, fmt, plural } from '@/lib/takmago';
import { cn } from '@/lib/utils';
import config from '@/routes/sistema/config';

type Fila = Producto & { activo: boolean; orden: number | null };
type Props = { productos: Fila[]; categorias: Record<Categoria, string> };

const NUM = 'pr-6 text-right';

function datos(p: Fila) {
    return {
        codigo: p.codigo,
        nombre: p.nombre,
        descripcion: p.descripcion ?? '',
        categoria: p.categoria,
        medida: p.medida ?? '',
        cajones_por_pallet: p.cajones_por_pallet,
        maples_por_cajon: p.maples_por_cajon,
        stock_minimo: p.stock_minimo ?? null,
        orden: p.orden,
        activo: p.activo,
    };
}

function Numero({ valor }: { valor: number | null }) {
    return valor ? (
        <span className="text-grafito">{fmt(valor)}</span>
    ) : (
        <span className="text-grafito">—</span>
    );
}

/**
 * Cómo se nombran las medidas en cada sistema: Recyclamen arma pallets de paquetes de cartones (maples de cartón);
 * Avícola, pallets de cajones de maples.
 */
function textos(sistema: Sistema) {
    return sistema.medidas.length > 0
        ? {
              porPallet: 'Paquetes por pallet',
              porBulto: 'Cartones por paquete',
              total: 'Cartones por pallet',
              color: 'Color',
              bajada: 'Las medidas se usan para pasar de paquetes a pallets y cartones en pedidos y stock.',
          }
        : {
              porPallet: 'Cajones por pallet',
              porBulto: 'Maples por cajón',
              total: 'Maples',
              color: 'Categoría',
              bajada: 'Las medidas se usan para pasar de cajones a pallets y maples en pedidos y stock.',
          };
}

function Formulario({
    producto,
    categorias,
    onCerrar,
}: {
    producto: Fila | null;
    categorias: Props['categorias'];
    onCerrar: () => void;
}) {
    const sistema = useSistema();
    const t = textos(sistema);
    const porMedida = sistema.medidas.length > 0;
    const { data, setData, post, put, processing, errors } = useForm(
        producto
            ? datos(producto)
            : {
                  codigo: '',
                  nombre: '',
                  descripcion: '',
                  categoria: Object.keys(categorias)[0] as Categoria,
                  medida: sistema.medidas[0] ?? '',
                  cajones_por_pallet: (porMedida ? 28 : 30) as number | null,
                  maples_por_cajon: (porMedida ? 125 : 12) as number | null,
                  stock_minimo: null as number | null,
                  orden: null as number | null,
                  activo: true,
              },
    );
    const guardar = () =>
        producto
            ? put(config.productos.update.url({ producto: producto.id }), {
                  preserveScroll: true,
                  onSuccess: onCerrar,
              })
            : post(config.productos.store.url(), { onSuccess: onCerrar });
    const numero = (v: string) => (v ? Number(v) : null);

    return (
        <Ventana
            abierto
            onCerrar={onCerrar}
            titulo={producto ? 'Editar producto' : 'Nuevo producto'}
            bajada={t.bajada}
            onGuardar={guardar}
            guardando={processing}
            guardar={producto ? 'Guardar cambios' : 'Crear producto'}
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
                    placeholder={
                        porMedida ? 'Maple R17 · violeta' : 'Huevo blanco'
                    }
                    className={INPUT}
                />
            </Campo>
            <div className={cn(porMedida && 'grid grid-cols-2 gap-4')}>
                {porMedida && (
                    <Campo label="Medida" error={errors.medida}>
                        <Lista
                            value={data.medida}
                            onChange={(e) => setData('medida', e.target.value)}
                        >
                            {[
                                ...new Set([
                                    ...sistema.medidas,
                                    ...(data.medida ? [data.medida] : []),
                                ]),
                            ].map((m) => (
                                <option key={m} value={m}>
                                    {m}
                                </option>
                            ))}
                        </Lista>
                    </Campo>
                )}
                <Campo label={t.color} error={errors.categoria}>
                    <Lista
                        value={data.categoria}
                        onChange={(e) =>
                            setData('categoria', e.target.value as Categoria)
                        }
                    >
                        {Object.entries(categorias).map(([v, l]) => (
                            <option key={v} value={v}>
                                {l}
                            </option>
                        ))}
                    </Lista>
                </Campo>
            </div>
            <div className="grid grid-cols-2 gap-4">
                <Campo label={t.porPallet} error={errors.cajones_por_pallet}>
                    <input
                        type="number"
                        min={1}
                        value={data.cajones_por_pallet ?? ''}
                        onChange={(e) =>
                            setData(
                                'cajones_por_pallet',
                                numero(e.target.value),
                            )
                        }
                        placeholder="Sin pallet"
                        className={INPUT}
                    />
                </Campo>
                <Campo label={t.porBulto} error={errors.maples_por_cajon}>
                    <input
                        type="number"
                        min={1}
                        value={data.maples_por_cajon ?? ''}
                        onChange={(e) =>
                            setData('maples_por_cajon', numero(e.target.value))
                        }
                        placeholder={porMedida ? 'Sin cartones' : 'Sin maples'}
                        className={INPUT}
                    />
                </Campo>
            </div>
            <Campo
                label={`Stock mínimo (${sistema.unidades.bulto[1]})`}
                error={errors.stock_minimo}
            >
                <input
                    type="number"
                    min={0}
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
                    Debajo de esta cantidad avisa que hay que reponerlo
                    {data.stock_minimo && data.cajones_por_pallet
                        ? `: son ${fmt(data.stock_minimo / data.cajones_por_pallet)} pallets.`
                        : '.'}
                </span>
            </Campo>
        </Ventana>
    );
}

export default function Productos({ productos, categorias }: Props) {
    const { auth } = usePage().props;
    const sistema = useSistema();
    const t = textos(sistema);
    const porMedida = sistema.medidas.length > 0;
    const editable = auth.user.permisos.productos === 'editar';
    // "1 pallet = 28 paquetes · 1 paquete = 125 cartones (3.500 cartones por pallet)", con las medidas en común.
    const comun = productos.find(
        (p) => p.cajones_por_pallet && p.maples_por_cajon,
    );
    const equivalencia =
        porMedida && comun
            ? ` · 1 pallet = ${fmt(comun.cajones_por_pallet ?? 0)} paquetes · 1 paquete = ${fmt(comun.maples_por_cajon ?? 0)} cartones (${fmt((comun.cajones_por_pallet ?? 0) * (comun.maples_por_cajon ?? 0))} cartones por pallet)`
            : '';
    const [q, setQ] = useState('');
    const [estado, setEstado] = useState('');
    const [form, setForm] = useState<Fila | 'nuevo' | null>(null);
    const [borrar, setBorrar] = useState<Fila | null>(null);
    useAltaDesdeUrl(editable, () => setForm('nuevo'));
    const lista = productos.filter(
        (p) =>
            (!q ||
                `${p.codigo} ${p.nombre}`
                    .toLowerCase()
                    .includes(q.toLowerCase())) &&
            (!estado || String(p.activo) === estado),
    );

    return (
        <>
            <Head title="Productos" />
            <Encabezado
                migas={[
                    { label: 'Configuración', href: config.index.url() },
                    { label: 'Productos' },
                ]}
                volver={config.index.url()}
                titulo="Productos"
                bajada={`${plural(productos.length, 'producto', 'productos')}${equivalencia}`}
                acciones={
                    editable && (
                        <Boton icono="plus" onClick={() => setForm('nuevo')}>
                            Nuevo producto
                        </Boton>
                    )
                }
            />

            <Tarjeta className="mt-6">
                <Herramientas>
                    <Buscador
                        className={porMedida ? 'sm:w-[453px]' : 'sm:w-[544px]'}
                        valor={q}
                        onBuscar={setQ}
                        placeholder="Buscar por código o nombre..."
                    />
                    <SelectFiltro
                        etiqueta="Estado"
                        valor={estado}
                        opciones={[
                            { valor: '', label: 'Todos' },
                            { valor: 'true', label: 'Activos' },
                            { valor: 'false', label: 'Inactivos' },
                        ]}
                        onChange={setEstado}
                        className={porMedida ? 'sm:w-[216px]' : 'sm:w-[260px]'}
                    />
                </Herramientas>
                <Tabla>
                    <thead>
                        <tr>
                            {porMedida ? (
                                <>
                                    <Th className="w-[33.6%]">Producto</Th>
                                    <Th className={`w-[16.6%] ${NUM}`}>
                                        {t.porPallet}
                                    </Th>
                                    <Th className={`w-[16.6%] ${NUM}`}>
                                        {t.porBulto}
                                    </Th>
                                    <Th className={`w-[16.6%] ${NUM}`}>
                                        {t.total}
                                    </Th>
                                </>
                            ) : (
                                <>
                                    <Th className="w-[28.6%]">Producto</Th>
                                    <Th className={`w-[17.88%] ${NUM}`}>
                                        Pallet / paquete
                                    </Th>
                                    <Th className={`w-[17.88%] ${NUM}`}>
                                        Cajón / unidad
                                    </Th>
                                    <Th className={`w-[13.11%] ${NUM}`}>
                                        Maples
                                    </Th>
                                </>
                            )}
                            <Th className="w-[14.3%]">Estado</Th>
                            <Th />
                        </tr>
                    </thead>
                    <tbody>
                        {lista.map((p) => {
                            const cpp = p.cajones_por_pallet;
                            const mpc = p.maples_por_cajon;

                            return (
                                <tr
                                    key={p.id}
                                    className={cn(
                                        !p.activo && '[&>td>*]:opacity-50',
                                    )}
                                >
                                    <Td>
                                        <span className="flex items-center gap-3">
                                            <Chip
                                                codigo={etiquetaProducto(p)}
                                                categoria={p.categoria}
                                                className="min-w-10"
                                            />
                                            <span className="min-w-0">
                                                <span className="block truncate font-semibold">
                                                    {p.nombre}
                                                </span>
                                                {!porMedida && (
                                                    <span className="mt-0.5 block truncate text-[12px] leading-4 text-tinta-2">
                                                        {p.descripcion}
                                                    </span>
                                                )}
                                            </span>
                                        </span>
                                    </Td>
                                    {porMedida ? (
                                        <>
                                            <Td className={NUM}>
                                                <Numero valor={cpp} />
                                            </Td>
                                            <Td className={NUM}>
                                                <Numero valor={mpc} />
                                            </Td>
                                        </>
                                    ) : (
                                        <>
                                            <Td className={NUM}>
                                                <Numero
                                                    valor={cpp ? 1 : null}
                                                />
                                            </Td>
                                            <Td className={NUM}>
                                                <Numero
                                                    valor={
                                                        cpp ?? (mpc ? 1 : null)
                                                    }
                                                />
                                            </Td>
                                        </>
                                    )}
                                    <Td className={NUM}>
                                        <Numero
                                            valor={cpp && mpc ? cpp * mpc : mpc}
                                        />
                                    </Td>
                                    <Td>
                                        <Interruptor
                                            activo={p.activo}
                                            disabled={!editable}
                                            onChange={(activo) =>
                                                router.put(
                                                    config.productos.update.url(
                                                        { producto: p.id },
                                                    ),
                                                    { ...datos(p), activo },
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
                                                    label={`Editar ${p.nombre}`}
                                                    onClick={() => setForm(p)}
                                                    className={ACCION_FILA}
                                                />
                                                <BotonIcono
                                                    icono="papelera"
                                                    label={`Eliminar ${p.nombre}`}
                                                    onClick={() => setBorrar(p)}
                                                    className={ACCION_FILA}
                                                />
                                            </span>
                                        )}
                                    </Td>
                                </tr>
                            );
                        })}
                        {!lista.length && (
                            <tr>
                                <Td
                                    colSpan={6}
                                    className="text-center text-[13px] text-tinta-2"
                                >
                                    No hay productos con esa búsqueda.
                                </Td>
                            </tr>
                        )}
                    </tbody>
                </Tabla>
                <Pie
                    izquierda={`Mostrando ${plural(lista.length, 'producto', 'productos')}`}
                />
            </Tarjeta>

            {form && (
                <Formulario
                    producto={form === 'nuevo' ? null : form}
                    categorias={categorias}
                    onCerrar={() => setForm(null)}
                />
            )}
            {borrar && (
                <Confirmar
                    abierto
                    onCerrar={() => setBorrar(null)}
                    titulo={`¿Eliminar ${borrar.nombre}?`}
                    texto="Si ya tiene pedidos o stock, queda dado de baja para conservar el historial."
                    accion={config.productos.destroy({ producto: borrar.id })}
                />
            )}
        </>
    );
}
