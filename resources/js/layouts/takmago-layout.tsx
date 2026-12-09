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
import { useFlashToast } from '@/hooks/use-flash-toast';
import { cn } from '@/lib/utils';
import { logout, sistemas } from '@/routes';
import avicola from '@/routes/avicola';
import { edit as perfil } from '@/routes/profile';
import type { SeccionPermiso } from '@/types';

/** Ancho del diseño: 1366 con 71 px a cada lado; en pantallas más anchas queda centrado. */
export function Contenedor({
    className,
    children,
}: {
    className?: string;
    children: ReactNode;
}) {
    return (
        <div
            className={cn('mx-auto w-full max-w-[1366px] px-[71px]', className)}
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
    useFlashToast();

    return (
        <div className="min-h-screen bg-fondo text-tinta">
            {/* En el Figma el borde inferior va por dentro de la barra: el alto total es 100 (o 76). */}
            <header className="border-b border-linea bg-white">
                {sistemas ? (
                    <div className="flex h-[75px] items-center justify-between px-12">
                        {barra}
                        <MenuUsuario simple />
                    </div>
                ) : (
                    <Contenedor className="flex h-[99px] items-center justify-between">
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

const PRINCIPAL: ItemMenu[] = [
    {
        label: 'Dashboard',
        icono: 'dashboard',
        href: avicola.dashboard.url(),
        seccion: 'dashboard',
    },
    {
        label: 'Pedidos',
        icono: 'pedidos',
        href: avicola.pedidos.index.url(),
        seccion: 'pedidos',
    },
    {
        label: 'Hoja de ruta',
        icono: 'ruta',
        href: avicola.hojaRuta.index.url(),
        seccion: 'hoja_ruta',
    },
    {
        label: 'Producto terminado',
        icono: 'pallet',
        href: avicola.produccion.create.url(),
        seccion: 'produccion',
        activo: '/avicola/produccion',
    },
    {
        label: 'Ingreso insumos',
        icono: 'pallet',
        href: avicola.ingresoInsumos.create.url(),
        seccion: 'ingreso_insumos',
        activo: '/avicola/ingreso-insumos',
    },
    {
        label: 'Stock',
        icono: 'stock',
        href: avicola.stock.index.url(),
        seccion: 'stock',
        activo: '/avicola/stock',
    },
    {
        label: 'Reporte',
        icono: 'reporte',
        href: avicola.reporte.index.url(),
        seccion: 'reporte',
    },
];

const CONFIGURACION: ItemMenu[] = [
    {
        label: 'Usuarios',
        icono: 'usuarios',
        href: avicola.config.usuarios.index.url(),
        seccion: 'usuarios',
    },
    {
        label: 'Roles',
        icono: 'roles',
        href: avicola.config.roles.index.url(),
        seccion: 'roles',
    },
    {
        label: 'Productos',
        icono: 'productos',
        href: avicola.config.productos.index.url(),
        seccion: 'productos',
    },
    {
        label: 'Clientes',
        icono: 'clientes',
        href: avicola.config.clientes.index.url(),
        seccion: 'clientes',
    },
    {
        label: 'Depósitos',
        icono: 'deposito',
        href: avicola.config.depositos.index.url(),
        seccion: 'depositos',
    },
    {
        label: 'Insumos',
        icono: 'pallet',
        href: avicola.config.insumos.index.url(),
        seccion: 'insumos',
    },
];

function ItemLateral({ item, sub }: { item: ItemMenu; sub?: boolean }) {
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

function MenuLateral({ titulo }: { titulo: string }) {
    const { auth } = usePage().props;
    const puede = (i: ItemMenu) => auth.user.permisos[i.seccion] !== 'ninguno';
    const principal = PRINCIPAL.filter(puede);
    const config = CONFIGURACION.filter(puede);
    const { isCurrentOrParentUrl } = useCurrentUrl();
    const [abierto, setAbierto] = useState(true);

    return (
        <div className="flex h-full flex-col px-4 pt-6 pb-4">
            <p className="pb-6 pl-2 text-[26px] leading-[normal] font-bold text-verde">
                {titulo}
            </p>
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
                                isCurrentOrParentUrl(avicola.config.index.url())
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

export function AvicolaLayout({ children }: { children: ReactNode }) {
    const [menu, setMenu] = useState(false);

    // El layout persiste entre páginas: el menú se cierra al navegar.
    useEffect(() => router.on('start', () => setMenu(false)), []);

    return (
        <Marco
            barra={
                <div className="flex items-center gap-4">
                    <Dialog.Root open={menu} onOpenChange={setMenu}>
                        <Dialog.Trigger
                            aria-label="Abrir menú"
                            className="inline-flex size-10 cursor-pointer items-center justify-center rounded-lg text-tinta hover:bg-gris-menu"
                        >
                            <Icono nombre="menu" size={20} />
                        </Dialog.Trigger>
                        <Dialog.Portal>
                            <Dialog.Overlay className="fixed inset-0 z-50 bg-black/30 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
                            <Dialog.Content className="fixed inset-y-0 left-0 z-50 w-[400px] max-w-[90vw] border-r border-linea bg-white shadow-xl outline-none data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left data-[state=open]:animate-in data-[state=open]:slide-in-from-left">
                                <Dialog.Title className="sr-only">
                                    Menú del sistema avícola
                                </Dialog.Title>
                                <Dialog.Description className="sr-only">
                                    Secciones a las que tenés acceso
                                </Dialog.Description>
                                <MenuLateral titulo="Avícola" />
                            </Dialog.Content>
                        </Dialog.Portal>
                    </Dialog.Root>
                    <span className="h-7 border-l border-linea" />
                    <Link
                        href={avicola.dashboard()}
                        className="text-[24px] leading-[29px] font-bold text-verde"
                    >
                        Avícola
                    </Link>
                </div>
            }
        >
            {children}
        </Marco>
    );
}
