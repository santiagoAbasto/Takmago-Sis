import { Head, Link, usePage } from '@inertiajs/react';
import { Icono } from '@/components/takmago/icono';
import type { NombreIcono } from '@/components/takmago/icono';
import { Boton, Encabezado, Tarjeta } from '@/components/takmago/ui';
import { useSistema } from '@/lib/sistema';
import { plural } from '@/lib/takmago';
import type { SeccionPermiso } from '@/types/auth';
import config from '@/routes/sistema/config';

type Resumen = {
    usuarios: { total: number; activos: number };
    roles: { total: number; secciones: number };
    productos: { total: number; categorias: number; medidas?: number };
    clientes: { total: number; tipos: number };
    depositos: { total: number; productivos: number };
    insumos: { total: number; categorias: number };
};

export default function ConfigIndex({ resumen: r }: { resumen: Resumen }) {
    const { auth } = usePage().props;
    const sistema = useSistema();
    // Recyclamen agrupa sus maples por medida (R17, R13); Avícola sus huevos por categoría.
    const porMedida = sistema.medidas.length > 0;
    const secciones: {
        clave: SeccionPermiso;
        titulo: string;
        icono: NombreIcono;
        detalle: string;
        texto: string;
        /** Sin esto, la tarjeta no ofrece dar de alta. */
        nuevo?: string;
        url: string;
    }[] = [
        {
            clave: 'usuarios',
            titulo: 'Usuarios',
            icono: 'usuarios',
            detalle: `${plural(r.usuarios.total, 'usuario', 'usuarios')} · ${plural(r.usuarios.activos, 'activo', 'activos')}`,
            texto: 'Personas que ingresan al sistema y su rol.',
            nuevo: 'Nuevo usuario',
            url: config.usuarios.index.url(),
        },
        {
            clave: 'roles',
            titulo: 'Roles',
            icono: 'roles',
            detalle: `${plural(r.roles.total, 'rol', 'roles')} · ${plural(r.roles.secciones, 'sección', 'secciones')}`,
            texto: 'Qué puede ver y hacer cada rol en cada sección.',
            nuevo: 'Nuevo rol',
            url: config.roles.index.url(),
        },
        {
            clave: 'productos',
            titulo: 'Productos',
            icono: 'productos',
            detalle: `${plural(r.productos.total, 'producto', 'productos')} · ${
                porMedida
                    ? plural(r.productos.medidas ?? 0, 'medida', 'medidas')
                    : plural(r.productos.categorias, 'categoría', 'categorías')
            }`,
            texto: porMedida
                ? 'Tipos de maple que se registran en stock y pedidos.'
                : 'Tipos de huevo que se registran en stock y pedidos.',
            nuevo: 'Nuevo producto',
            url: config.productos.index.url(),
        },
        {
            clave: 'productos',
            titulo: 'Etiqueta',
            icono: 'imprimir',
            detalle: 'Una por pallet · 10 × 15 cm',
            texto: 'Qué se imprime en la etiqueta del pallet y qué llevan el QR y la barra.',
            url: config.etiqueta.edit.url(),
        },
        {
            clave: 'clientes',
            titulo: 'Clientes',
            icono: 'clientes',
            detalle: `${plural(r.clientes.total, 'cliente', 'clientes')} · ${plural(r.clientes.tipos, 'tipo', 'tipos')}`,
            texto: 'Empresas y comercios a los que se les vende.',
            nuevo: 'Nuevo cliente',
            url: config.clientes.index.url(),
        },
        {
            clave: 'depositos',
            titulo: 'Depósitos',
            icono: 'deposito',
            detalle: `${plural(r.depositos.total, 'depósito', 'depósitos')} · ${plural(r.depositos.productivos, 'productivo', 'productivos')}`,
            texto: 'Dónde se produce, se guarda stock o se vende.',
            nuevo: 'Nuevo depósito',
            url: config.depositos.index.url(),
        },
        {
            clave: 'insumos',
            titulo: 'Insumos',
            icono: 'productos',
            detalle: `${plural(r.insumos.total, 'insumo', 'insumos')} · ${plural(r.insumos.categorias, 'categoría', 'categorías')}`,
            texto: porMedida
                ? 'Materiales que se consumen al producir: tintas, químicos, pallets y bolsas.'
                : 'Materiales que se consumen al producir: maples, cajas, estuches y etiquetas.',
            nuevo: 'Nuevo insumo',
            url: config.insumos.index.url(),
        },
    ];

    return (
        <>
            <Head title="Configuración" />
            <Encabezado
                titulo="Configuración"
                bajada="Administrá usuarios, roles, productos, clientes y depósitos del sistema. Podés dar de alta, editar o dar de baja cada uno."
            />
            <div className="mt-6 grid grid-cols-1 items-start gap-6 sm:grid-cols-2 xl:grid-cols-4">
                {secciones
                    .filter(
                        (s) =>
                            (auth.user.permisos[s.clave] ?? 'ninguno') !==
                            'ninguno',
                    )
                    .map((s) => (
                        <Tarjeta key={s.titulo}>
                            <div className="border-b border-linea-suave px-6 pt-6 pb-5">
                                <div className="flex items-center gap-3">
                                    <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-[10px] bg-verde-50 text-verde">
                                        <Icono nombre={s.icono} size={20} />
                                    </span>
                                    <span>
                                        <span className="block text-[18px] leading-[23px] font-semibold text-tinta">
                                            {s.titulo}
                                        </span>
                                        <span className="mt-0.5 block text-[13px] leading-[17px] text-tinta-2">
                                            {s.detalle}
                                        </span>
                                    </span>
                                </div>
                                <p className="mt-3.5 text-[13px] leading-[17px] text-grafito">
                                    {s.texto}
                                </p>
                            </div>
                            <div className="flex items-center justify-between border-t border-linea-suave px-6 pt-4 pb-5">
                                {s.nuevo &&
                                auth.user.permisos[s.clave] === 'editar' ? (
                                    <Boton
                                        variante="secundario"
                                        icono="plus"
                                        href={`${s.url}?nuevo=1`}
                                    >
                                        {s.nuevo}
                                    </Boton>
                                ) : (
                                    <span />
                                )}
                                <Link
                                    href={s.url}
                                    className="inline-flex items-center gap-1.5 text-[13px] leading-[17px] font-semibold text-verde hover:underline"
                                >
                                    Administrar {s.titulo.toLowerCase()}{' '}
                                    <Icono nombre="flecha-derecha" size={16} />
                                </Link>
                            </div>
                        </Tarjeta>
                    ))}
            </div>
        </>
    );
}
