import type { Sistema } from '@/lib/sistema';
import type { Auth } from '@/types/auth';
import type { FlashToast } from '@/types/ui';

declare module 'react' {
    interface InputHTMLAttributes<T> {
        passwordrules?: string;
    }
}

declare module '@inertiajs/core' {
    export interface InertiaConfig {
        sharedPageProps: {
            name: string;
            auth: Auth;
            sidebarOpen: boolean;
            /** Sistema en el que se está (null en el hub y en el perfil). */
            sistema: Sistema | null;
            /** Alarma de stock mínimo: cuántos productos e insumos hay que reponer. */
            avisosStock: number;
            [key: string]: unknown;
        };
        flashDataType: {
            toast?: FlashToast;
            /** Producción recién registrada que tiene etiquetas para imprimir. */
            etiquetas?: { movimiento: number; pallets: number };
        };
    }
}
