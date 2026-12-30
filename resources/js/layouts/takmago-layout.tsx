import * as Dialog from '@radix-ui/react-dialog';
import { Link, router, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Icono } from '@/components/takmago/icono';
import type { NombreIcono } from '@/components/takmago/icono';
import { Avatar } from '@/components/takmago/ui';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useCurrentUrl } from '@/hooks/use-current-url';
import { cn } from '@/lib/utils';
import { logout, sistemas } from '@/routes';
import { useSistema } from '@/lib/sistema';
import type { Sistema } from '@/lib/sistema';
import rutas from '@/routes/sistema';
import { edit as perfil } from '@/routes/profile';
import type { SeccionPermiso } from '@/types';

/**
 * Márgenes del diseño: el Figma de Avícola mide 1366 con 71 px a cada lado y el de Recyclamen 1600 con 100 px.
 * Desde 1536 px se usan 100 px y el contenido llega hasta 1400; más ancho queda centrado.
 * En tablet y celular el margen se achica para no perder espacio.
 */
export function Contenedor({
    className,
    children,
}: {
    className?: string;
    children: ReactNode;
}) {
    return (
        <div
            className={cn(
                'mx-auto w-full max-w-[1600px] px-4 sm:px-8 xl:px-[71px] 2xl:px-[100px]',
                className,
            )}
        >
            {children}
        </div>
    );
}

/** En la pantalla de sistemas el Figma muestra al usuario sin flecha y con otra tipografía. */
function MenuUsuario({ simple }: { simple?: boolean }) {
    const { auth } = usePage().props;

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                className={cn(
                    'flex cursor-pointer items-center gap-3 rounded-[10px] outline-none',
                    !simple && 'py-1.5 pr-2.5 pl-1.5 hover:bg-gris-menu',
                )}
            >
                <Avatar nombre={auth.user.name} />
                <span className="text-left">
                    <span
                        className={cn(
                            'block text-tinta',
                            simple
                                ? 'text-[15px] leading-[normal] font-medium'
                                : 'text-[14px] leading-5 font-semibold',
                        )}
                    >
                        {auth.user.name}
                    </span>
                    <span
                        className={cn(
                            'mt-0.5 block text-[12px]',
                            simple
                                ? 'leading-[normal] text-tinta-3'
                                : 'leading-[18px] text-tinta-2',
                        )}
                    >
                        {auth.user.rol ?? 'Sin rol'}
                    </span>
                </span>
                {!simple && (
                    <Icono
                        nombre="chevron-abajo"
                        size={20}
                        className="text-tinta-2"
                    />
                )}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem asChild>
                    <Link href={sistemas()} className="cursor-pointer">
                        <Icono nombre="dashboard" size={16} /> Cambiar de
                        sistema
                    </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                    <Link href={perfil()} className="cursor-pointer">
                        <Icono nombre="usuario" size={16} /> Mi perfil
                    </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                    <Link
                        href={logout()}
                        as="button"
                        className="w-full cursor-pointer"
                    >
                        <Icono nombre="cerrar-sesion" size={16} /> Cerrar sesión
                    </Link>
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

function Marco({
    barra,
    sistemas,
    children,
}: {
    barra: ReactNode;
    /** Barra de la pantalla de sistemas: 76 px de alto y 48 px a los costados, de borde a borde. */
    sistemas?: boolean;
    children: ReactNode;
}) {
    return (
        <div className="min-h-screen bg-fondo text-tinta">
            {/* En el Figma el borde inferior va por dentro de la barra: el alto total es 100 (o 76). */}
            <header className="border-b border-linea bg-white">
                {sistemas ? (
                    <div className="flex h-[75px] items-center justify-between px-4 sm:px-12">
                        {barra}
                        <MenuUsuario simple />
                    </div>
                ) : (
                    <Contenedor className="flex h-[72px] items-center justify-between sm:h-[99px]">
                        {barra}
                        <MenuUsuario />
                    </Contenedor>
                )}
            </header>
            <main className="pb-16">
                <Contenedor>{children}</Contenedor>
            </main>
        </div>
    );
}

export function Logo({ className }: { className?: string }) {
    // En el Figma el logo es una imagen (1149×254) y no vectores: se usa esa misma imagen.
    return (
        <img
            src="/takmago-logo.png"
            alt="Takmago"
            className={cn('h-[42px] w-auto', className)}
        />
    );
}

export function SistemasLayout({ children }: { children: ReactNode }) {
    return (
        <Marco
            sistemas
            barra={
                <Link href={sistemas()} aria-label="Elegir sistema">
                    <Logo />
                </Link>
            }
        >
            {children}
        </Marco>
    );
}

type ItemMenu = {
    label: string;
    icono: NombreIcono;
    href: string;
    seccion: SeccionPermiso;
    activo?: string;
};

/** Las URLs se arman al dibujar: el {sistema} lo completa la URL actual (ver app.tsx). */
function menu(): { principal: ItemMenu[]; configuracion: ItemMenu[] } {
    return {
        principal: [
            {
                label: 'Dashboard',
                icono: 'dashboard',
                href: rutas.dashboard.url(),
                seccion: 'dashboard',
            },
            {
                label: 'Pedidos',
                icono: 'pedidos',
                href: rutas.pedidos.index.url(),
                seccion: 'pedidos',
            },
            {
                label: 'Hoja de ruta',
                icono: 'ruta',
                href: rutas.hojaRuta.index.url(),
                seccion: 'hoja_ruta',
            },
            {
                label: 'Producto terminado',
                icono: 'pallet',
                href: rutas.produccion.create.url(),
                seccion: 'produccion',
                activo: rutas.produccion.create.url(),
            },
            {
                label: 'Ingreso insumos',
                icono: 'pallet',
                href: rutas.ingresoInsumos.create.url(),
                seccion: 'ingreso_insumos',
                activo: rutas.ingresoInsumos.create.url(),
            },
            {
                label: 'Stock',
                icono: 'stock',
                href: rutas.stock.index.url(),
                seccion: 'stock',
                activo: rutas.stock.index.url(),
            },
            {
                label: 'Escanear pallets',
                icono: 'escanear',
                href: rutas.escaneo.index.url(),
                seccion: 'escaneo',
            },
            {
                label: 'Ajustes de stock',
                icono: 'editar',
                href: rutas.ajustes.index.url(),
                seccion: 'ajustes',
            },
            {
                label: 'Reporte',
                icono: 'reporte',
                href: rutas.reporte.index.url(),
                seccion: 'reporte',
            },
        ],
        configuracion: [
            {
                label: 'Usuarios',
                icono: 'usuarios',
                href: rutas.config.usuarios.index.url(),
                seccion: 'usuarios',
            },
            {
                label: 'Roles',
                icono: 'roles',
                href: rutas.config.roles.index.url(),
                seccion: 'roles',
            },
            {
                label: 'Productos',
                icono: 'productos',
                href: rutas.config.productos.index.url(),
                seccion: 'productos',
            },
            {
                label: 'Etiqueta',
                icono: 'imprimir',
                href: rutas.config.etiqueta.edit.url(),
                seccion: 'productos',
            },
            {
                label: 'Clientes',
                icono: 'clientes',
                href: rutas.config.clientes.index.url(),
                seccion: 'clientes',
            },
            {
                label: 'Depósitos',
                icono: 'deposito',
                href: rutas.config.depositos.index.url(),
                seccion: 'depositos',
            },
            {
                label: 'Insumos',
                icono: 'pallet',
                href: rutas.config.insumos.index.url(),
                seccion: 'insumos',
            },
        ],
    };
}

/** Cuántos productos e insumos hay que reponer: se ve en el menú y en su botón, desde cualquier pantalla. */
function AvisoStock({
    total,
    className,
}: {
    total: number;
    className?: string;
}) {
    return total > 0 ? (
        <span
            title={`${total} para reponer`}
            className={cn(
                'ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-700 px-1.5 text-[11px] leading-none font-bold text-white',
                className,
            )}
        >
            {total}
            <span className="sr-only"> para reponer</span>
        </span>
    ) : null;
}

function ItemLateral({ item, sub }: { item: ItemMenu; sub?: boolean }) {
    const { avisosStock } = usePage().props;
    const { isCurrentOrParentUrl } = useCurrentUrl();
    const activo = isCurrentOrParentUrl(item.activo ?? item.href);

    return (
        <Link
            href={item.href}
            className={cn(
                'flex items-center rounded-lg text-[14px] leading-5 transition-colors',
                sub ? 'h-10 gap-2.5 pr-3.5 pl-3' : 'h-11 gap-3 px-3.5',
                activo
                    ? 'bg-verde-50 font-semibold text-verde'
                    : 'font-medium text-grafito hover:bg-gris-menu',
            )}
        >
            <Icono
                nombre={item.icono}
                size={sub ? 18 : 20}
                className={activo ? 'text-verde' : 'text-tinta-2'}
            />
            {item.label}
            {item.seccion === 'stock' && <AvisoStock total={avisosStock} />}
        </Link>
    );
}

function TituloGrupo({ children }: { children: ReactNode }) {
    return (
        <p className="mt-5 mb-1 pb-1.5 pl-3.5 text-[11px] leading-[17px] font-semibold tracking-[0.06em] text-tinta-3 uppercase">
            {children}
        </p>
    );
}

function MenuLateral({ sistema }: { sistema: Sistema }) {
    const { auth } = usePage().props;
    // Una sección que el sistema no tiene (Depósitos en Recyclamen) no viene en los permisos.
    const puede = (i: ItemMenu) =>
        (auth.user.permisos[i.seccion] ?? 'ninguno') !== 'ninguno';
    const { principal: todos, configuracion } = menu();
    const principal = todos.filter(puede);
    const config = configuracion.filter(puede);
    const { isCurrentOrParentUrl } = useCurrentUrl();
    const [abierto, setAbierto] = useState(true);

    return (
        <div className="flex h-full flex-col px-4 pt-6 pb-4">
            <div className="pb-6 pl-2">
                <LogoSistema sistema={sistema} />
            </div>
            <div className="border-t border-linea" />
            <nav className="flex-1 overflow-y-auto">
                {principal.length > 0 && (
                    <>
                        <TituloGrupo>Principal</TituloGrupo>
                        <div className="flex flex-col gap-1">
                            {principal.map((i) => (
                                <ItemLateral key={i.label} item={i} />
                            ))}
                        </div>
                    </>
                )}
                {config.length > 0 && (
                    <>
                        <TituloGrupo>Sistema</TituloGrupo>
                        <button
                            type="button"
                            onClick={() => setAbierto(!abierto)}
                            aria-expanded={abierto}
                            className={cn(
                                'flex h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3.5 text-[14px] leading-5 font-semibold hover:bg-gris-menu',
                                isCurrentOrParentUrl(rutas.config.index.url())
                                    ? 'text-verde'
                                    : 'text-tinta',
                            )}
                        >
                            <Icono
                                nombre="configuracion"
                                size={20}
                                className="text-tinta-2"
                            />
                            Configuración
                            <Icono
                                nombre={
                                    abierto ? 'chevron-arriba' : 'chevron-abajo'
                                }
                                size={20}
                                className="ml-auto text-tinta-2"
                            />
                        </button>
                        {abierto && (
                            <div className="mt-0.5 ml-[23px] flex flex-col gap-0.5 border-l border-linea pl-3">
                                {config.map((i) => (
                                    <ItemLateral key={i.label} item={i} sub />
                                ))}
                            </div>
                        )}
                    </>
                )}
            </nav>
            <div className="mt-4 flex h-16 items-center gap-3 rounded-[10px] bg-gris-menu p-3">
                <Avatar
                    nombre={auth.user.name}
                    className="size-9 text-[13px] leading-[19px]"
                />
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] leading-5 font-semibold">
                        {auth.user.name}
                    </span>
                    <span className="mt-0.5 block text-[12px] leading-[18px] text-tinta-2">
                        {auth.user.rol ?? 'Sin rol'}
                    </span>
                </span>
                <Link
                    href={logout()}
                    as="button"
                    aria-label="Cerrar sesión"
                    title="Cerrar sesión"
                    className="cursor-pointer rounded-md p-1.5 text-tinta-2 hover:bg-white hover:text-tinta"
                >
                    <Icono nombre="cerrar-sesion" size={20} />
                </Link>
            </div>
        </div>
    );
}

/** Avícola se presenta con su nombre; Recyclamen con su logo (imagen del Figma, 69 × 72). */
function LogoSistema({ sistema }: { sistema: Sistema }) {
    if (sistema.slug === 'recyclamen') {
        return (
            <img
                src="/recyclamen-logo.png"
                alt="Recyclamen"
                className="h-[56px] w-[54px] object-contain sm:h-[72px] sm:w-[69px]"
            />
        );
    }

    return (
        <span className="block text-[24px] leading-[29px] font-bold text-verde">
            {sistema.nombre}
        </span>
    );
}

export function SistemaLayout({ children }: { children: ReactNode }) {
    const [abierto, setAbierto] = useState(false);
    const sistema = useSistema();
    const { avisosStock } = usePage().props;

    // El layout persiste entre páginas: el menú se cierra al navegar.
    useEffect(() => router.on('start', () => setAbierto(false)), []);

    return (
        <Marco
            barra={
                <div className="flex items-center gap-4">
                    <Dialog.Root open={abierto} onOpenChange={setAbierto}>
                        <Dialog.Trigger
                            aria-label="Abrir menú"
                            className="relative inline-flex size-10 cursor-pointer items-center justify-center rounded-lg text-tinta hover:bg-gris-menu"
                        >
                            <Icono nombre="menu" size={20} />
                            <AvisoStock
                                total={avisosStock}
                                className="absolute -top-1 -right-1"
                            />
                        </Dialog.Trigger>
                        <Dialog.Portal>
                            <Dialog.Overlay className="fixed inset-0 z-50 bg-black/30 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
                            <Dialog.Content className="fixed inset-y-0 left-0 z-50 w-[400px] max-w-[90vw] border-r border-linea bg-white shadow-xl outline-none data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left data-[state=open]:animate-in data-[state=open]:slide-in-from-left">
                                <Dialog.Title className="sr-only">
                                    Menú de {sistema.nombre}
                                </Dialog.Title>
                                <Dialog.Description className="sr-only">
                                    Secciones a las que tenés acceso
                                </Dialog.Description>
                                <MenuLateral sistema={sistema} />
                            </Dialog.Content>
                        </Dialog.Portal>
                    </Dialog.Root>
                    <span className="h-7 border-l border-linea" />
                    <Link href={rutas.inicio()} aria-label={sistema.nombre}>
                        <LogoSistema sistema={sistema} />
                    </Link>
                </div>
            }
        >
            {children}
        </Marco>
    );
}
