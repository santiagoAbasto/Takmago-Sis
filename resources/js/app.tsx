import { createInertiaApp, type ResolvedComponent } from '@inertiajs/react';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import AuthLayout from '@/layouts/auth-layout';
import SettingsLayout from '@/layouts/settings/layout';
import { SistemaLayout, SistemasLayout } from '@/layouts/takmago-layout';
import { setUrlDefaults } from '@/wayfinder';

/**
 * Sistema de la página que se está mostrando (lo manda el servidor). Las rutas de Wayfinder lo usan para el
 * {sistema} de la URL: rutas.pedidos.index.url() da /avicola/pedidos o /recyclamen/pedidos.
 */
let sistemaActual: string | null = null;
setUrlDefaults(() => (sistemaActual ? { sistema: sistemaActual } : {}));

const appName = import.meta.env.VITE_APP_NAME || 'Takmago';
const pages = import.meta.glob<{ default: ResolvedComponent }>(
    './pages/**/*.tsx',
);

void createInertiaApp({
    resolve: async (name) => {
        const page = pages[`./pages/${name}.tsx`];

        if (!page) {
            throw new Error(`No se encontró la página de Inertia: ${name}`);
        }

        return (await page()).default;
    },
    title: (title) => (title ? `${title} - ${appName}` : appName),
    layout: (name, page) => {
        // Se resuelve antes de dibujar la página: sus URLs ya salen con el sistema correcto.
        sistemaActual =
            (page.props.sistema as { slug?: string } | null)?.slug ?? null;

        switch (true) {
            case name === 'auth/login':
                return null;
            case name.startsWith('auth/'):
                return AuthLayout;
            case name.startsWith('sistema/') ||
                name.startsWith('avicola/') ||
                name.startsWith('recyclamen/'):
                return SistemaLayout;
            case name.startsWith('settings/'):
                return [SistemasLayout, SettingsLayout];
            default:
                return SistemasLayout;
        }
    },
    strictMode: true,
    withApp(app) {
        return (
            <TooltipProvider delayDuration={0}>
                {app}
                <Toaster />
            </TooltipProvider>
        );
    },
    progress: {
        color: '#2E8540',
    },
});
