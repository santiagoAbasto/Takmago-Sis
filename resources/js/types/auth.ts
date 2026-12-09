import type { Nivel } from '@/lib/avicola';

export type SeccionPermiso =
    | 'dashboard'
    | 'pedidos'
    | 'hoja_ruta'
    | 'produccion'
    | 'ingreso_insumos'
    | 'stock'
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
    permisos: Record<SeccionPermiso, Nivel>;
    [key: string]: unknown;
};

export type Auth = {
    user: User;
};
