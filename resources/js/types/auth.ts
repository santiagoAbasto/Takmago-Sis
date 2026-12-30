import type { Nivel } from '@/lib/takmago';

export type SeccionPermiso =
    | 'dashboard'
    | 'pedidos'
    | 'hoja_ruta'
    | 'produccion'
    | 'ingreso_insumos'
    | 'stock'
    | 'escaneo'
    | 'ajustes'
    | 'reporte'
    | 'usuarios'
    | 'roles'
    | 'productos'
    | 'clientes'
    | 'depositos'
    | 'insumos';

export type User = {
    id: number;
    name: string;
    email: string;
    rol: string | null;
    es_chofer: boolean;
    deposito_id: number | null;
    turno: string | null;
    /** Los del sistema en el que está; en Recyclamen no hay `depositos`. */
    permisos: Partial<Record<SeccionPermiso, Nivel>>;
    /** Sistemas a los que puede entrar ('avicola', 'recyclamen'). */
    sistemas: string[];
    [key: string]: unknown;
};

export type Auth = {
    user: User;
};
