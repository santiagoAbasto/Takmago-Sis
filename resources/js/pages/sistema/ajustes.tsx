import { Head } from '@inertiajs/react';
import { useState } from 'react';
import {
    Articulo,
    TablaAjustes,
    diferencia,
} from '@/components/takmago/ajuste';
import type { Ajuste } from '@/components/takmago/ajuste';
import {
    Boton,
    Buscador,
    Encabezado,
    FechaFiltro,
    Herramientas,
    Pie,
    Tarjeta,
    TarjetaTitulo,
    useFiltros,
} from '@/components/takmago/ui';
import { useSistema } from '@/lib/sistema';
import { fecha, plural } from '@/lib/takmago';
import rutas from '@/routes/sistema/ajustes';

type Props = {
    filtros: { desde: string; hasta: string };
    /** Del más nuevo al más viejo. */
    ajustes: Ajuste[];
};

/** Artículos con más ajustes en el período, con sus últimos motivos distintos. */
function masAjustados(ajustes: Ajuste[]) {
    const grupos = new Map<string, Ajuste[]>();
    ajustes.forEach((a) =>
        grupos.set(a.articulo, [...(grupos.get(a.articulo) ?? []), a]),
    );

    return [...grupos.values()]
        .sort((a, b) => b.length - a.length)
        .slice(0, 6)
        .map((g) => ({
            ultimo: g[0],
            veces: g.length,
            neto: g.reduce((s, a) => s + a.cambio, 0),
            motivos: [
                ...new Set(g.map((a) => a.motivo).filter((m) => m !== null)),
            ].slice(0, 3),
        }));
}

export default function Ajustes({ filtros, ajustes }: Props) {
    const sistema = useSistema();
    const filtrar = useFiltros(rutas.index.url(), filtros);
    const [q, setQ] = useState('');
    const visibles = ajustes.filter((a) =>
        `${a.codigo} ${a.nombre} ${a.motivo ?? ''} ${a.usuario ?? ''}`
            .toLowerCase()
            .includes(q.toLowerCase()),
    );

    return (
        <>
            <Head title="Ajustes de stock" />
            <Encabezado
                titulo="Ajustes de stock"
                bajada="Cada corrección a mano de productos e insumos: quién la hizo, cuándo, de cuánto a cuánto y por qué."
                accionesAbajo
                acciones={
                    <Boton
                        variante="secundario"
                        icono="reporte"
                        href={rutas.export.url({}, { query: filtros })}
                        descarga
                    >
                        Exportar ajustes
                    </Boton>
                }
            />

            {ajustes.length > 0 && (
                <Tarjeta className="mt-6 p-6">
                    <TarjetaTitulo
                        sinRelleno
                        titulo="Lo que más se ajusta"
                        bajada={`Del ${fecha(filtros.desde)} al ${fecha(filtros.hasta)}. Si un artículo se repite, conviene mirar el motivo.`}
                    />
                    <ul className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                        {masAjustados(ajustes).map((m) => (
                            <li
                                key={m.ultimo.articulo}
                                className="rounded-[10px] border border-linea p-4 text-[14px]"
                            >
                                <Articulo
                                    ajuste={m.ultimo}
                                    detalle={`${plural(m.veces, 'ajuste', 'ajustes')} · ${m.neto ? `${diferencia(sistema, m.ultimo, m.neto)} en total` : 'sin diferencia en total'}`}
                                />
                                {m.motivos.length > 0 && (
                                    <p className="mt-3 text-[13px] leading-[18px] break-words text-grafito">
                                        {m.motivos.join(' · ')}
                                    </p>
                                )}
                            </li>
                        ))}
                    </ul>
                </Tarjeta>
            )}

            <Tarjeta className="mt-6">
                <Herramientas>
                    <Buscador
                        valor={q}
                        onBuscar={setQ}
                        placeholder="Buscar por artículo, motivo o persona..."
                    />
                    <FechaFiltro
                        etiqueta="Desde"
                        valor={filtros.desde}
                        onChange={(desde) => filtrar({ desde })}
                        className="w-full sm:w-[190px]"
                    />
                    <FechaFiltro
                        etiqueta="Hasta"
                        valor={filtros.hasta}
                        onChange={(hasta) => filtrar({ hasta })}
                        className="w-full sm:w-[190px]"
                    />
                </Herramientas>
                {/* shortcut: el período va entero, sin paginar; si llega a miles de ajustes, paginar en el servidor. */}
                <TablaAjustes ajustes={visibles} />
                <Pie
                    izquierda={`Mostrando ${plural(visibles.length, 'ajuste', 'ajustes')}`}
                />
            </Tarjeta>
        </>
    );
}
