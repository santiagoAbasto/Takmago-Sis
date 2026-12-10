import { Head, Link, usePage } from '@inertiajs/react';
import { Icono } from '@/components/takmago/icono';
import type { NombreIcono } from '@/components/takmago/icono';
import { cn } from '@/lib/utils';
import { inicio } from '@/routes/sistema';

type Sistema = {
    titulo: string;
    texto: string;
    icono: NombreIcono;
    color: string;
    fondo: string;
    /** Slug del sistema: si el usuario tiene acceso, la tarjeta lo lleva a su primera sección habilitada. */
    slug?: string;
};

const SISTEMAS: Sistema[] = [
    {
        titulo: 'Sistema avícola',
        texto: 'Producción de huevos, pedidos, stock y depósitos del galpón.',
        icono: 'productos',
        color: 'text-verde',
        fondo: 'bg-verde-50',
        slug: 'avicola',
    },
    {
        titulo: 'Recyclamen',
        texto: 'Proceso de reciclado y trazabilidad de los materiales.',
        icono: 'recargar',
        color: 'text-blue-700',
        fondo: 'bg-blue-100',
        slug: 'recyclamen',
    },
    {
        titulo: 'Análisis de ventas',
        texto: 'Reportes, métricas y evolución comercial de las unidades.',
        icono: 'analisis',
        color: 'text-amber-700',
        fondo: 'bg-amber-100',
    },
];

function Tarjeta({ s, href }: { s: Sistema; href?: string }) {
    const cuerpo = (
        <>
            <span
                className={cn(
                    'inline-flex size-[68px] items-center justify-center rounded-[18px]',
                    s.fondo,
                    s.color,
                )}
            >
                <Icono nombre={s.icono} size={34} />
            </span>
            <h2 className="mt-[18px] text-[22px] leading-[normal] font-semibold text-tinta">
                {s.titulo}
            </h2>
            <p className="mt-[18px] text-[15px] leading-[22.5px] text-tinta-2">
                {s.texto}
            </p>
            <span
                className={cn(
                    'mt-6 inline-flex items-center gap-1.5 text-[15px] leading-[normal] font-semibold',
                    href ? s.color : 'text-tinta-3',
                )}
            >
                {href ? (
                    <>
                        Ingresar <Icono nombre="flecha-derecha" size={18} />
                    </>
                ) : s.slug ? (
                    'Sin acceso'
                ) : (
                    'Próximamente'
                )}
            </span>
        </>
    );
    const clases =
        'block w-full max-w-[380px] rounded-[20px] border border-linea bg-white p-[30px] text-left shadow-[0_10px_28px_-6px_rgba(16,24,40,0.06)]';

    return href ? (
        <Link
            href={href}
            className={cn(
                clases,
                'transition-shadow hover:shadow-[0_12px_32px_-8px_rgba(16,24,40,0.14)]',
            )}
        >
            {cuerpo}
        </Link>
    ) : (
        <div className={clases} aria-disabled>
            {cuerpo}
        </div>
    );
}

export default function Sistemas() {
    const { auth } = usePage().props;
    const nombre = auth.user.name.split(' ')[0];

    return (
        <>
            <Head title="Elegí un sistema" />
            {/* El bloque queda centrado en el alto que deja la barra (el -mb compensa el pb-16 del layout). */}
            <div className="-mb-16 flex min-h-[calc(100vh-76px)] flex-col items-center justify-center">
                <h1 className="text-center text-[28px] leading-[normal] font-bold text-tinta sm:text-[40px]">
                    Elegí un sistema para ingresar
                </h1>
                <p className="mt-3.5 w-[640px] max-w-full text-center text-[18px] leading-[normal] text-tinta-2">
                    Bienvenido de nuevo, {nombre}. Seleccioná con qué sistema
                    querés trabajar hoy.
                </p>
                <div className="mt-10 flex w-full flex-col items-center gap-7 py-6 sm:mt-[52px] lg:flex-row lg:justify-center lg:py-0">
                    {SISTEMAS.map((s) => (
                        <Tarjeta
                            key={s.titulo}
                            s={s}
                            href={
                                s.slug && auth.user.sistemas.includes(s.slug)
                                    ? inicio.url({ sistema: s.slug })
                                    : undefined
                            }
                        />
                    ))}
                </div>
            </div>
        </>
    );
}
