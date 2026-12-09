import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useState } from 'react';
import { Icono } from '@/components/takmago/icono';
import type { NombreIcono } from '@/components/takmago/icono';
import {
    ACCION_FILA,
    Boton,
    BotonIcono,
    Campo,
    Confirmar,
    Encabezado,
    INPUT,
    Interruptor,
    Pie,
    Tabla,
    Tarjeta,
    Td,
    Th,
    Ventana,
    useAltaDesdeUrl,
} from '@/components/takmago/ui';
import type { Nivel } from '@/lib/takmago';
import { plural } from '@/lib/takmago';
import { cn } from '@/lib/utils';
import config from '@/routes/sistema/config';

type Rol = {
    id: number;
    nombre: string;
    es_chofer: boolean;
    permisos: Record<string, Nivel>;
    users_count: number;
};
type Props = { roles: Rol[]; secciones: Record<string, string> };

const BARRA: Record<string, string> = {
    Administrador: 'bg-verde',
    Vendedor: 'bg-blue-700',
    Operario: 'bg-amber-700',
    Encargado: 'bg-violet-700',
    Supervisor: 'bg-teal-700',
    Chofer: 'bg-red-700',
};
const NIVEL: Record<
    Nivel,
    { icono: NombreIcono; clase: string; label: string; siguiente: Nivel }
> = {
    editar: {
        icono: 'editar',
        clase: 'bg-verde-50 text-verde',
        label: 'Editar',
        siguiente: 'ver',
    },
    ver: {
        icono: 'ojo',
        clase: 'bg-blue-100 text-blue-700',
        label: 'Solo ver',
        siguiente: 'ninguno',
    },
    ninguno: {
        icono: 'candado',
        clase: 'bg-gris text-tinta-3',
        label: 'Sin acceso',
        siguiente: 'editar',
    },
};

function descripcion(rol: Rol, total: number) {
    const editar = Object.values(rol.permisos).filter(
        (n) => n === 'editar',
    ).length;

    if (editar === total) {
        return 'Acceso total, incluida la configuración';
    }

    return rol.es_chofer
        ? 'Ve solo sus entregas en la hoja de ruta'
        : `Edita ${editar} de ${total} secciones`;
}

function Formulario({
    rol,
    onCerrar,
}: {
    rol: Rol | null;
    onCerrar: () => void;
}) {
    const { data, setData, post, put, processing, errors } = useForm({
        nombre: rol?.nombre ?? '',
        es_chofer: rol?.es_chofer ?? false,
    });
    const guardar = () =>
        rol
            ? put(config.roles.update.url({ rol: rol.id }), {
                  preserveScroll: true,
                  onSuccess: onCerrar,
              })
            : post(config.roles.store.url(), { onSuccess: onCerrar });

    return (
        <Ventana
            abierto
            onCerrar={onCerrar}
            titulo={rol ? 'Editar rol' : 'Nuevo rol'}
            bajada={
                rol
                    ? undefined
                    : 'Empieza sin acceso a ninguna sección: después marcá los permisos en la tabla.'
            }
            onGuardar={guardar}
            guardando={processing}
            guardar={rol ? 'Guardar cambios' : 'Crear rol'}
        >
            <Campo label="Nombre del rol" error={errors.nombre}>
                <input
                    value={data.nombre}
                    onChange={(e) => setData('nombre', e.target.value)}
                    className={INPUT}
                    autoFocus
                />
            </Campo>
            <div className="flex items-center justify-between gap-4 rounded-lg border border-linea px-4 py-3">
                <span>
                    <span className="block text-[14px] font-medium text-tinta">
                        Es chofer
                    </span>
                    <span className="block text-[12px] text-tinta-2">
                        Aparece para asignar en pedidos y hojas de ruta, y ve
                        solo sus entregas.
                    </span>
                </span>
                <Interruptor
                    activo={data.es_chofer}
                    label={data.es_chofer ? 'Sí' : 'No'}
                    onChange={(v) => setData('es_chofer', v)}
                />
            </div>
        </Ventana>
    );
}

export default function Roles({ roles, secciones }: Props) {
    const { auth } = usePage().props;
    const editable = auth.user.permisos.roles === 'editar';
    const [form, setForm] = useState<Rol | 'nuevo' | null>(null);
    const [borrar, setBorrar] = useState<Rol | null>(null);
    const claves = Object.keys(secciones);

    useAltaDesdeUrl(editable, () => setForm('nuevo'));

    const cambiar = (rol: Rol, seccion: string) =>
        router.put(
            config.roles.update.url({ rol: rol.id }),
            {
                permisos: {
                    ...rol.permisos,
                    [seccion]:
                        NIVEL[rol.permisos[seccion] ?? 'ninguno'].siguiente,
                },
            },
            { preserveScroll: true },
        );

    return (
        <>
            <Head title="Roles" />
            <Encabezado
                migas={[
                    { label: 'Configuración', href: config.index.url() },
                    { label: 'Roles' },
                ]}
                volver={config.index.url()}
                titulo="Roles"
                bajada={`${plural(roles.length, 'rol', 'roles')} · definí qué puede ver y hacer cada uno`}
                acciones={
                    editable && (
                        <Boton icono="plus" onClick={() => setForm('nuevo')}>
                            Nuevo rol
                        </Boton>
                    )
                }
            />

            <Tarjeta className="mt-6">
                <Tabla>
                    <thead>
                        <tr>
                            <Th className="w-[33.37%]">Rol</Th>
                            <Th className="w-[17.88%]">Usuarios</Th>
                            <Th>Secciones con acceso</Th>
                            <Th className="w-[7.15%]" />
                        </tr>
                    </thead>
                    <tbody>
                        {roles.map((r) => {
                            const con = claves.filter(
                                (c) =>
                                    r.permisos[c] &&
                                    r.permisos[c] !== 'ninguno',
                            );

                            return (
                                <tr key={r.id} className="h-[76px]">
                                    <Td>
                                        <span className="flex items-center gap-3">
                                            <span
                                                className={cn(
                                                    'h-9 w-1 shrink-0 rounded-sm',
                                                    BARRA[r.nombre] ??
                                                        'bg-tinta-3',
                                                )}
                                            />
                                            <span>
                                                <span className="block text-[15px] leading-5 font-semibold">
                                                    {r.nombre}
                                                </span>
                                                <span className="mt-0.5 block text-[13px] leading-[17px] whitespace-nowrap text-tinta-2">
                                                    {descripcion(
                                                        r,
                                                        claves.length,
                                                    )}
                                                </span>
                                            </span>
                                        </span>
                                    </Td>
                                    <Td className="text-grafito">
                                        {plural(
                                            r.users_count,
                                            'usuario',
                                            'usuarios',
                                        )}
                                    </Td>
                                    <Td className="text-grafito">
                                        {con.length === claves.length
                                            ? 'Todas las secciones'
                                            : con.length
                                              ? con
                                                    .map((c) => secciones[c])
                                                    .join(', ')
                                              : 'Ninguna'}
                                    </Td>
                                    <Td className="pr-5 text-right whitespace-nowrap">
                                        {editable && (
                                            <span className="inline-flex items-center gap-4">
                                                <BotonIcono
                                                    icono="editar"
                                                    label={`Editar rol ${r.nombre}`}
                                                    onClick={() => setForm(r)}
                                                    className={ACCION_FILA}
                                                />
                                                <BotonIcono
                                                    icono="papelera"
                                                    label={`Eliminar rol ${r.nombre}`}
                                                    title={
                                                        r.users_count
                                                            ? 'Tiene usuarios: asignales otro rol antes de borrarlo.'
                                                            : undefined
                                                    }
                                                    disabled={r.users_count > 0}
                                                    onClick={() => setBorrar(r)}
                                                    className={ACCION_FILA}
                                                />
                                            </span>
                                        )}
                                    </Td>
                                </tr>
                            );
                        })}
                    </tbody>
                </Tabla>
            </Tarjeta>

            <Tarjeta className="mt-6">
                <div className="flex items-center justify-between px-6 py-5">
                    <div>
                        <h2 className="text-[16px] leading-[21px] font-semibold text-tinta">
                            Permisos por sección
                        </h2>
                        <p className="mt-0.5 text-[13px] leading-[17px] text-tinta-2">
                            {editable
                                ? 'Tocá una celda para cambiar el permiso'
                                : 'Qué puede hacer cada rol en cada sección'}
                        </p>
                    </div>
                    <div className="flex items-center gap-5 text-[13px] leading-[17px] text-grafito">
                        {(['editar', 'ver', 'ninguno'] as Nivel[]).map((n) => (
                            <span key={n} className="flex items-center gap-1.5">
                                <Icono nombre={NIVEL[n].icono} size={14} />
                                {NIVEL[n].label}
                            </span>
                        ))}
                    </div>
                </div>
                <div className="overflow-x-auto border-t border-linea">
                    <table className="w-full table-fixed">
                        <thead className="bg-cabecera">
                            <tr className="border-b border-linea">
                                <th className="h-10 w-[150px] pl-4 text-left text-[11px] leading-[14px] font-semibold tracking-[0.04em] text-tinta-3 uppercase">
                                    Rol
                                </th>
                                {claves.map((c) => (
                                    <th
                                        key={c}
                                        className="px-1 text-center text-[11px] leading-[14px] font-semibold tracking-[0.04em] text-tinta-3 uppercase"
                                    >
                                        {secciones[c]}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {roles.map((r) => (
                                <tr
                                    key={r.id}
                                    className="h-14 border-b border-linea-suave last:border-0"
                                >
                                    <td className="pl-4 text-[14px] leading-[18px] font-semibold text-tinta">
                                        {r.nombre}
                                    </td>
                                    {claves.map((c) => {
                                        const n =
                                            NIVEL[r.permisos[c] ?? 'ninguno'];

                                        return (
                                            <td key={c} className="text-center">
                                                <button
                                                    type="button"
                                                    disabled={!editable}
                                                    onClick={() =>
                                                        cambiar(r, c)
                                                    }
                                                    title={`${secciones[c]}: ${n.label}`}
                                                    aria-label={`${r.nombre} en ${secciones[c]}: ${n.label}. Cambiar a ${NIVEL[n.siguiente].label}`}
                                                    className={cn(
                                                        'inline-flex size-7 items-center justify-center rounded-md',
                                                        n.clase,
                                                        editable &&
                                                            'cursor-pointer hover:ring-2 hover:ring-borde',
                                                    )}
                                                >
                                                    <Icono
                                                        nombre={n.icono}
                                                        size={16}
                                                    />
                                                </button>
                                            </td>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <Pie
                    izquierda={`${plural(roles.length, 'rol', 'roles')} · ${plural(claves.length, 'sección', 'secciones')}`}
                />
            </Tarjeta>

            {form && (
                <Formulario
                    rol={form === 'nuevo' ? null : form}
                    onCerrar={() => setForm(null)}
                />
            )}
            {borrar && (
                <Confirmar
                    abierto
                    onCerrar={() => setBorrar(null)}
                    titulo={`¿Eliminar el rol ${borrar.nombre}?`}
                    texto="El rol no tiene usuarios, así que se borra del todo."
                    accion={config.roles.destroy({ rol: borrar.id })}
                />
            )}
        </>
    );
}
