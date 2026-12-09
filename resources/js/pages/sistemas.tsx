import { Head, Link, usePage } from '@inertiajs/react';
import { Icono } from '@/components/takmago/icono';
import type { NombreIcono } from '@/components/takmago/icono';
import { cn } from '@/lib/utils';
import avicola from '@/routes/avicola';

type Sistema = {
    titulo: string;
    texto: string;
    icono: NombreIcono;
    color: string;
    fondo: string;
    href?: string;
};

const SISTEMAS: Sistema[] = [
    {
        titulo: 'Sistema avícola',
        texto: 'Producción de huevos, pedidos, stock y depósitos del galpón.',
        icono: 'productos',
        color: 'text-verde',
        fondo: 'bg-verde-50',
        href: avicola.dashboard.url(),
    },
    {
        titulo: 'Recyclamen',
        texto: 'Proceso de reciclado y trazabilidad de los materiales.',
        icono: 'recargar',
        color: 'text-blue-700',
        fondo: 'bg-blue-100',
    },
    {
        titulo: 'Análisis de ventas',
        texto: 'Reportes, métricas y evolución comercial de las unidades.',
        icono: 'analisis',
        color: 'text-amber-700',
        fondo: 'bg-amber-100',
    },
];

function Tarjeta({ s }: { s: Sistema }) {
    const cuerpo = (
        <>
            <span
                className={cn(
                    'inline-flex size-[68px] items-center justify-center rounded-[14px]',
                    s.fondo,
                    s.color,
                )}
            >
                <Icono nombre={s.icono} size={28} />
            </span>
            <h2 className="mt-6 text-[22px] leading-7 font-semibold text-tinta">
                {s.titulo}
            </h2>
            <p className="mt-4 text-[15px] leading-[23px] text-tinta-2">
                {s.texto}
            </p>
            <span
                className={cn(
                    'mt-6 inline-flex items-center gap-2 text-[15px] font-semibold',
                    s.href ? s.color : 'text-tinta-3',
                )}
            >
                {s.href ? (
                    <>
                        Ingresar <Icono nombre="flecha-derecha" size={16} />
                    </>
                ) : (
                    'Próximamente'
                )}
            </span>
        </>
    );
    const clases =
        'block rounded-2xl border border-linea bg-white p-[30px] text-left';

    return s.href ? (
        <Link
            href={s.href}
            className={cn(
                clases,
                'transition-shadow hover:shadow-[0_8px_24px_-12px_rgba(0,0,0,0.18)]',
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
            <div className="flex min-h-[calc(100vh-100px-64px)] flex-col items-center justify-center pt-16">
                <h1 className="text-center text-[40px] leading-[48px] font-bold tracking-[-0.02em] text-tinta">
                    Elegí un sistema para ingresar
                </h1>
                <p className="mt-3.5 max-w-[640px] text-center text-[17px] leading-[22px] text-tinta-2">
                    Bienvenido de nuevo, {nombre}. Seleccioná con qué sistema
                    querés trabajar hoy.
                </p>
                <div className="mt-[52px] grid w-full grid-cols-3 gap-7">
                    {SISTEMAS.map((s) => (
                        <Tarjeta key={s.titulo} s={s} />
                    ))}
                </div>
            </div>
        </>
    );
}
