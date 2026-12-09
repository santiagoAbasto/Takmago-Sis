import { Head, useForm, usePage } from '@inertiajs/react';
import { Icono } from '@/components/takmago/icono';
import {
    Contador,
    Encabezado,
    Segmento,
    SelectFiltro,
    Solapas,
    Tarjeta,
    TarjetaTitulo,
} from '@/components/takmago/ui';
import type { Deposito } from '@/lib/takmago';
import { cn } from '@/lib/utils';
import ingresoInsumos from '@/routes/sistema/ingreso-insumos';

type Insumo = {
    id: number;
    codigo: string;
    nombre: string;
    categoria: string;
    unidad: string;
};
type Tipo = 'ingreso' | 'consumo';

type Props = {
    insumos: Insumo[];
    categorias: string[];
    depositos: Deposito[];
    defaults: { deposito_id: number | null };
    historial: number;
};

/** Sigla de cada categoría, como en el Figma (el código del insumo queda en el título del botón). */
const SIGLA: Record<string, string> = {
    Maples: 'MP',
    'Cajas y estuches': 'CE',
    Embalaje: 'EM',
    'Tintas y etiquetas': 'TE',
    Marbetes: 'MB',
    // Recyclamen
    Tintas: 'TI',
    Químicos: 'QU',
    'Pallets y bolsas': 'PB',
    'Materia prima': 'MP',
};

/** Tarjeta de insumo del Figma: ancho según el nombre; elegida, verde claro con borde y nombre verdes. */
function Ficha({
    insumo,
    elegido,
    onClick,
}: {
    insumo: Insumo;
    elegido: boolean;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            aria-pressed={elegido}
            title={insumo.codigo}
            onClick={onClick}
            className={cn(
                'flex h-[60px] max-w-full cursor-pointer items-center gap-2.5 rounded-[10px] bg-white pr-[17px] pl-[15px] text-left transition-colors',
                elegido
                    ? 'bg-verde-50 ring-[1.5px] ring-verde ring-inset'
                    : 'ring-1 ring-linea ring-inset hover:bg-cabecera',
            )}
        >
            <span className="inline-flex h-9 min-w-10 shrink-0 items-center justify-center rounded-lg bg-gris px-1 text-[13px] leading-[17px] font-bold text-grafito">
                {SIGLA[insumo.categoria] ?? insumo.codigo}
            </span>
            <span
                className={cn(
                    'truncate text-[14px] leading-[18px] font-semibold sm:whitespace-nowrap',
                    elegido ? 'text-verde' : 'text-tinta',
                )}
            >
                {insumo.nombre}
            </span>
        </button>
    );
}

export default function IngresoInsumosCreate({
    insumos,
    categorias,
    depositos,
    defaults,
    historial,
}: Props) {
    const { auth } = usePage().props;
    const editable = auth.user.permisos.ingreso_insumos === 'editar';
    const { data, setData, post, processing, errors, reset } = useForm({
        insumo_id: null as number | null,
        deposito_id: defaults.deposito_id ?? depositos[0]?.id ?? null,
        tipo: 'consumo' as Tipo,
        cantidad: 0,
    });
    const elegido = insumos.find((i) => i.id === data.insumo_id);
    const consumo = data.tipo === 'consumo';
    const unidad = elegido?.unidad ?? 'unidades';
    const cuantos = ['unidades', 'cajas'].includes(unidad)
        ? '¿Cuántas'
        : '¿Cuántos';

    return (
        <>
            <Head title="Ingreso de insumos" />
            <Encabezado
                titulo="Ingreso de insumos"
                bajada="Registrá el consumo de insumos y descontá del stock, o sumá lo que llega."
            />
            <Solapas
                items={[
                    {
                        label: consumo
                            ? 'Registro de consumo'
                            : 'Registro de ingreso',
                        href: ingresoInsumos.create.url(),
                        activa: true,
                    },
                    {
                        label: 'Historial',
                        total: historial,
                        href: ingresoInsumos.index.url(),
                        activa: false,
                    },
                ]}
            />

            <div className="mt-6 space-y-6">
                <Tarjeta className="space-y-5 p-4 sm:p-6">
                    <TarjetaTitulo
                        sinRelleno
                        titulo="1. Elegí el insumo"
                        bajada={
                            consumo
                                ? 'Tocá el insumo que usaste.'
                                : 'Tocá el insumo que llegó.'
                        }
                        acciones={
                            depositos.length > 1 && (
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
                            )
                        }
                    />
                    {categorias.map((c) => {
                        const lista = insumos.filter((i) => i.categoria === c);

                        return (
                            lista.length > 0 && (
                                <div key={c}>
                                    <p className="mb-3 text-[11px] leading-[14px] font-semibold tracking-[0.04em] text-tinta-3 uppercase">
                                        {c}
                                    </p>
                                    <div className="flex flex-wrap gap-3">
                                        {lista.map((i) => (
                                            <Ficha
                                                key={i.id}
                                                insumo={i}
                                                elegido={
                                                    i.id === data.insumo_id
                                                }
                                                onClick={() =>
                                                    setData('insumo_id', i.id)
                                                }
                                            />
                                        ))}
                                    </div>
                                </div>
                            )
                        );
                    })}
                    {(errors.insumo_id || errors.deposito_id) && (
                        <p className="text-[13px] text-red-700">
                            {errors.insumo_id ?? errors.deposito_id}
                        </p>
                    )}
                </Tarjeta>

                <Tarjeta className="space-y-5 p-4 sm:p-6">
                    <TarjetaTitulo
                        sinRelleno
                        titulo={`2. ${cuantos} ${unidad} ${consumo ? 'descontás' : 'ingresan'}?`}
                        bajada={
                            consumo
                                ? 'Ajustá las unidades a descontar del stock.'
                                : 'Ajustá las unidades a sumar al stock.'
                        }
                        acciones={
                            <Segmento<Tipo>
                                valor={data.tipo}
                                opciones={[
                                    { valor: 'consumo', label: 'Consumo' },
                                    { valor: 'ingreso', label: 'Ingreso' },
                                ]}
                                onChange={(tipo) => setData('tipo', tipo)}
                            />
                        }
                    />
                    <Contador
                        valor={data.cantidad}
                        onChange={(v) => setData('cantidad', v)}
                        unidad={unidad}
                        rapidos={[1, 5, 10, 50]}
                    />
                    {errors.cantidad && (
                        <p className="text-[13px] text-red-700">
                            {errors.cantidad}
                        </p>
                    )}
                </Tarjeta>

                {editable && (
                    <div className="space-y-2.5">
                        <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row">
                            <button
                                type="button"
                                onClick={() => reset('insumo_id', 'cantidad')}
                                className="h-12 w-full cursor-pointer rounded-lg border border-borde bg-white text-[13px] leading-[17px] font-medium text-grafito hover:bg-cabecera sm:w-40"
                            >
                                Cancelar
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    post(ingresoInsumos.store.url(), {
                                        preserveScroll: true,
                                        onSuccess: () =>
                                            reset('insumo_id', 'cantidad'),
                                    })
                                }
                                disabled={
                                    processing ||
                                    !data.insumo_id ||
                                    !data.cantidad
                                }
                                className="inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-verde text-[15px] leading-5 font-semibold text-white hover:bg-[#276f36] disabled:cursor-not-allowed disabled:opacity-50 sm:w-[280px]"
                            >
                                {consumo
                                    ? 'Descontar del stock'
                                    : 'Ingresar stock'}{' '}
                                <Icono nombre="flecha-derecha" size={18} />
                            </button>
                        </div>
                        <p className="text-right text-[12px] leading-4 text-tinta-3">
                            {consumo
                                ? 'Al confirmar, se descontará la cantidad del stock de insumos.'
                                : 'Al confirmar, se sumará la cantidad al stock de insumos.'}
                        </p>
                    </div>
                )}
            </div>
        </>
    );
}
