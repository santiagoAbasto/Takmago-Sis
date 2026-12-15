import { Head } from '@inertiajs/react';
import { Icono } from '@/components/takmago/icono';
import {
    Badge,
    Encabezado,
    Pie,
    Paginacion,
    Solapas,
    Tabla,
    Tarjeta,
    Td,
    Th,
} from '@/components/takmago/ui';
import { fraccion, useSistema } from '@/lib/sistema';
import type { Paginado } from '@/lib/takmago';
import { fecha, fmt, hora } from '@/lib/takmago';
import ingresoInsumos from '@/routes/sistema/ingreso-insumos';

type Movimiento = {
    id: number;
    tipo: 'ingreso' | 'consumo';
    cantidad: number;
    created_at: string;
    insumo: { id: number; codigo: string; nombre: string; unidad: string };
    deposito: { id: number; nombre: string };
    user: { id: number; name: string } | null;
    /** Consumo automático: de qué pedido (Avícola) o producción (Recyclamen) salió. */
    pedido_id: number | null;
    stock_movimiento_id: number | null;
};

export default function IngresoInsumosIndex({
    movimientos,
}: {
    movimientos: Paginado<Movimiento>;
}) {
    const sistema = useSistema();
    // Con un solo depósito no hace falta la columna, y las cantidades se leen como en la planilla (1/4, 1,5).
    const variosDepositos = sistema.multiDeposito;

    return (
        <>
            <Head title="Historial de insumos" />
            <Encabezado
                titulo="Ingreso de insumos"
                bajada="Registrá el consumo de insumos y descontá del stock, o sumá lo que llega."
            />
            <Solapas
                items={[
                    {
                        label: 'Registro de consumo',
                        href: ingresoInsumos.create.url(),
                        activa: false,
                    },
                    {
                        label: 'Historial',
                        total: movimientos.total,
                        href: ingresoInsumos.index.url(),
                        activa: true,
                    },
                ]}
            />

            <Tarjeta className="mt-6">
                <Tabla>
                    <thead>
                        <tr>
                            <Th>Fecha</Th>
                            {variosDepositos && <Th>Depósito</Th>}
                            <Th>Movimiento</Th>
                            <Th>Insumo</Th>
                            <Th className="text-right">Cantidad</Th>
                            <Th>Cargado por</Th>
                        </tr>
                    </thead>
                    <tbody>
                        {movimientos.data.map((m) => (
                            <tr key={m.id}>
                                <Td>
                                    <span className="block font-medium">
                                        {fecha(m.created_at)}
                                    </span>
                                    <span className="mt-0.5 block text-[12px] leading-4 text-tinta-2">
                                        {hora(m.created_at)} hs
                                    </span>
                                </Td>
                                {variosDepositos && (
                                    <Td>
                                        <span className="flex items-center gap-2 font-medium">
                                            <Icono
                                                nombre="deposito"
                                                size={18}
                                                className="text-tinta-2"
                                            />
                                            {m.deposito.nombre}
                                        </span>
                                    </Td>
                                )}
                                <Td>
                                    <Badge
                                        className={
                                            m.tipo === 'ingreso'
                                                ? 'bg-verde-50 text-verde'
                                                : 'bg-amber-100 text-amber-700'
                                        }
                                    >
                                        {m.tipo === 'ingreso'
                                            ? 'Ingreso'
                                            : m.pedido_id
                                              ? `Consumo automático · pedido #${String(m.pedido_id).padStart(4, '0')}`
                                              : m.stock_movimiento_id
                                                ? 'Consumo automático · producción'
                                                : 'Consumo'}
                                    </Badge>
                                </Td>
                                <Td>
                                    <span className="flex items-center gap-3">
                                        <span className="inline-flex h-8 min-w-8 items-center justify-center rounded-md bg-gris px-1.5 text-[12px] font-bold text-grafito">
                                            {m.insumo.codigo}
                                        </span>
                                        <span className="font-semibold">
                                            {m.insumo.nombre}
                                        </span>
                                    </span>
                                </Td>
                                <Td className="text-right whitespace-nowrap tabular-nums">
                                    <span
                                        className={
                                            m.cantidad < 0
                                                ? 'font-bold text-amber-700'
                                                : 'font-bold text-verde'
                                        }
                                    >
                                        {m.cantidad > 0 ? '+' : '−'}
                                        {variosDepositos
                                            ? fmt(Math.abs(m.cantidad))
                                            : fraccion(Math.abs(m.cantidad))}
                                    </span>
                                    <span className="ml-1.5 text-tinta-2">
                                        {m.insumo.unidad}
                                    </span>
                                </Td>
                                <Td>{m.user?.name ?? '—'}</Td>
                            </tr>
                        ))}
                        {!movimientos.data.length && (
                            <tr>
                                <Td
                                    colSpan={variosDepositos ? 6 : 5}
                                    className="text-center text-[13px] text-tinta-2"
                                >
                                    Todavía no hay movimientos de insumos.
                                </Td>
                            </tr>
                        )}
                    </tbody>
                </Tabla>
                <Pie
                    izquierda={
                        <>
                            Mostrando {fmt(movimientos.data.length)} de{' '}
                            {fmt(movimientos.total)} movimientos
                            <Paginacion pagina={movimientos} />
                        </>
                    }
                />
            </Tarjeta>
        </>
    );
}
