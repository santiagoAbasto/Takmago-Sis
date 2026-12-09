import { Head, router, useForm, usePage } from '@inertiajs/react';
import { useState } from 'react';
import { Icono } from '@/components/takmago/icono';
import {
    ACCION_FILA,
    Badge,
    Boton,
    BotonIcono,
    Buscador,
    Campo,
    Confirmar,
    Encabezado,
    Herramientas,
    INPUT,
    Interruptor,
    Lista,
    Pie,
    SelectFiltro,
    Tabla,
    Tarjeta,
    Td,
    Th,
    Ventana,
    opcionesDeposito,
    useAltaDesdeUrl,
} from '@/components/takmago/ui';
import type { Deposito, Turno } from '@/lib/takmago';
import { useSistema } from '@/lib/sistema';
import {
    COLOR_ROL,
    COLOR_TURNO,
    TURNOS,
    cuando,
    iniciales,
    plural,
} from '@/lib/takmago';
import { cn } from '@/lib/utils';
import config from '@/routes/sistema/config';

type Usuario = {
    id: number;
    name: string;
    email: string;
    role_id: number;
    deposito_id: number | null;
    turno: Turno | null;
    activo: boolean;
    ultimo_acceso_at: string | null;
    role: { id: number; nombre: string };
    deposito: { id: number; nombre: string } | null;
};

type Props = {
    usuarios: Usuario[];
    roles: { id: number; nombre: string }[];
    depositos: Deposito[];
};

/** Datos que pide el servidor al guardar (el alta lleva contraseña; en la edición es opcional). */
function datos(u: Usuario) {
    return {
        name: u.name,
        email: u.email,
        password: '',
        role_id: u.role_id,
        deposito_id: u.deposito_id,
        turno: u.turno,
        activo: u.activo,
    };
}

function Formulario({
    usuario,
    roles,
    depositos,
    onCerrar,
}: {
    usuario: Usuario | null;
    roles: Props['roles'];
    depositos: Deposito[];
    onCerrar: () => void;
}) {
    const sistema = useSistema();
    // Con un solo depósito (Recyclamen) el usuario no elige depósito.
    const multi = sistema.multiDeposito;
    const { data, setData, post, put, processing, errors } = useForm(
        usuario
            ? datos(usuario)
            : {
                  name: '',
                  email: '',
                  password: '',
                  role_id: roles[0]?.id ?? 0,
                  deposito_id: null as number | null,
                  turno: null as Turno | null,
                  activo: true,
              },
    );
    const guardar = () =>
        usuario
            ? put(config.usuarios.update.url({ usuario: usuario.id }), {
                  preserveScroll: true,
                  onSuccess: onCerrar,
              })
            : post(config.usuarios.store.url(), { onSuccess: onCerrar });

    return (
        <Ventana
            abierto
            onCerrar={onCerrar}
            titulo={usuario ? 'Editar usuario' : 'Nuevo usuario'}
            bajada="Con el correo y la contraseña ingresa al sistema."
            onGuardar={guardar}
            guardando={processing}
            guardar={usuario ? 'Guardar cambios' : 'Crear usuario'}
        >
            <Campo label="Nombre y apellido" error={errors.name}>
                <input
                    value={data.name}
                    onChange={(e) => setData('name', e.target.value)}
                    className={INPUT}
                    autoFocus
                />
            </Campo>
            <Campo label="Correo" error={errors.email}>
                <input
                    type="email"
                    value={data.email}
                    onChange={(e) => setData('email', e.target.value)}
                    className={INPUT}
                    autoComplete="off"
                />
            </Campo>
            <Campo
                label={usuario ? 'Contraseña nueva (opcional)' : 'Contraseña'}
                error={errors.password}
            >
                <input
                    type="password"
                    value={data.password}
                    onChange={(e) => setData('password', e.target.value)}
                    className={INPUT}
                    autoComplete="new-password"
                />
            </Campo>
            <Campo label="Rol" error={errors.role_id}>
                <Lista
                    value={data.role_id}
                    onChange={(e) => setData('role_id', Number(e.target.value))}
                >
                    {roles.map((r) => (
                        <option key={r.id} value={r.id}>
                            {r.nombre}
                        </option>
                    ))}
                </Lista>
            </Campo>
            <div className={cn('grid gap-4', multi && 'grid-cols-2')}>
                {multi && (
                    <Campo label="Depósito" error={errors.deposito_id}>
                        <Lista
                            value={data.deposito_id ?? ''}
                            onChange={(e) =>
                                setData(
                                    'deposito_id',
                                    e.target.value
                                        ? Number(e.target.value)
                                        : null,
                                )
                            }
                        >
                            <option value="">Todos</option>
                            {depositos.map((d) => (
                                <option key={d.id} value={d.id}>
                                    {d.nombre}
                                </option>
                            ))}
                        </Lista>
                    </Campo>
                )}
                <Campo label="Turno" error={errors.turno}>
                    <Lista
                        value={data.turno ?? ''}
                        onChange={(e) =>
                            setData(
                                'turno',
                                (e.target.value || null) as Turno | null,
                            )
                        }
                    >
                        <option value="">Sin turno</option>
                        {Object.entries({
                            ...sistema.turnos,
                            // Un turno de otro sistema (Noche) se conserva al editar.
                            ...(data.turno && !sistema.turnos[data.turno]
                                ? { [data.turno]: TURNOS[data.turno] }
                                : {}),
                        }).map(([v, l]) => (
                            <option key={v} value={v}>
                                {l}
                            </option>
                        ))}
                    </Lista>
                </Campo>
            </div>
        </Ventana>
    );
}

export default function Usuarios({ usuarios, roles, depositos }: Props) {
    const { auth } = usePage().props;
    const multi = useSistema().multiDeposito;
    const editable = auth.user.permisos.usuarios === 'editar';
    const [q, setQ] = useState('');
    const [rol, setRol] = useState('');
    const [estado, setEstado] = useState('');
    const [deposito, setDeposito] = useState('');
    const [form, setForm] = useState<Usuario | 'nuevo' | null>(null);
    const [borrar, setBorrar] = useState<Usuario | null>(null);

    useAltaDesdeUrl(editable, () => setForm('nuevo'));

    const lista = usuarios.filter(
        (u) =>
            (!q ||
                `${u.name} ${u.email}`
                    .toLowerCase()
                    .includes(q.toLowerCase())) &&
            (!rol || String(u.role_id) === rol) &&
            (!estado || String(u.activo) === estado) &&
            (!deposito || String(u.deposito_id ?? '') === deposito),
    );
    const activos = usuarios.filter((u) => u.activo).length;

    return (
        <>
            <Head title="Usuarios" />
            <Encabezado
                migas={[
                    { label: 'Configuración', href: config.index.url() },
                    { label: 'Usuarios' },
                ]}
                volver={config.index.url()}
                titulo="Usuarios"
                bajada={`${plural(usuarios.length, 'usuario', 'usuarios')} · ${plural(activos, 'activo', 'activos')}`}
                acciones={
                    editable && (
                        <Boton icono="plus" onClick={() => setForm('nuevo')}>
                            Nuevo usuario
                        </Boton>
                    )
                }
            />

            <Tarjeta className="mt-6">
                <Herramientas>
                    <Buscador
                        className={multi ? 'sm:w-[544px]' : 'sm:w-[453px]'}
                        valor={q}
                        onBuscar={setQ}
                        placeholder="Buscar por nombre o email..."
                    />
                    <SelectFiltro
                        etiqueta="Rol"
                        valor={rol}
                        opciones={[
                            { valor: '', label: 'Todos' },
                            ...roles.map((r) => ({
                                valor: String(r.id),
                                label: r.nombre,
                            })),
                        ]}
                        onChange={setRol}
                        className={multi ? 'sm:w-[260px]' : 'sm:w-[216px]'}
                    />
                    <SelectFiltro
                        etiqueta="Estado"
                        valor={estado}
                        opciones={[
                            { valor: '', label: 'Todos' },
                            { valor: 'true', label: 'Activos' },
                            { valor: 'false', label: 'Inactivos' },
                        ]}
                        onChange={setEstado}
                        className={multi ? 'sm:w-[260px]' : 'sm:w-[216px]'}
                    />
                    {multi && (
                        <SelectFiltro
                            etiqueta="Depósito"
                            valor={deposito}
                            opciones={opcionesDeposito(depositos)}
                            onChange={setDeposito}
                            className="sm:w-[260px]"
                        />
                    )}
                </Herramientas>
                <Tabla>
                    <thead>
                        <tr>
                            {multi ? (
                                <>
                                    <Th className="w-[23.84%]">Usuario</Th>
                                    <Th className="w-[17.88%]">Rol</Th>
                                    <Th className="w-[10.73%]">Depósito</Th>
                                    <Th className="w-[9.54%]">Turno</Th>
                                    <Th className="w-[13.11%]">
                                        Último acceso
                                    </Th>
                                    <Th className="w-[13.11%]">Estado</Th>
                                </>
                            ) : (
                                <>
                                    <Th className="w-[26.2%]">Usuario</Th>
                                    <Th className="w-[20.2%]">Rol</Th>
                                    <Th className="w-[11.9%]">Turno</Th>
                                    <Th className="w-[15.5%]">Último acceso</Th>
                                    <Th className="w-[13.11%]">Estado</Th>
                                </>
                            )}
                            <Th />
                        </tr>
                    </thead>
                    <tbody>
                        {lista.map((u) => {
                            const color =
                                COLOR_ROL[u.role.nombre] ??
                                'bg-gris text-grafito';
                            const yo = u.id === auth.user.id;

                            return (
                                <tr
                                    key={u.id}
                                    className={cn(
                                        !u.activo && '[&>td>*]:opacity-50',
                                    )}
                                >
                                    <Td>
                                        <span className="flex items-center gap-3">
                                            <span
                                                className={cn(
                                                    'inline-flex size-8 shrink-0 items-center justify-center rounded-full text-[12px] leading-4 font-semibold',
                                                    color,
                                                )}
                                            >
                                                {iniciales(u.name)}
                                            </span>
                                            <span className="min-w-0">
                                                <span className="block truncate font-semibold">
                                                    {u.name}
                                                </span>
                                                <span className="mt-0.5 block truncate text-[12px] leading-4 text-tinta-2">
                                                    {u.email}
                                                </span>
                                            </span>
                                        </span>
                                    </Td>
                                    <Td>
                                        <Badge className={color}>
                                            {u.role.nombre}
                                        </Badge>
                                    </Td>
                                    {multi && (
                                        <Td>
                                            <span className="flex items-center gap-2 text-grafito">
                                                <Icono
                                                    nombre="deposito"
                                                    size={16}
                                                    className="text-tinta-2"
                                                />
                                                {u.deposito?.nombre ?? 'Todos'}
                                            </span>
                                        </Td>
                                    )}
                                    <Td>
                                        {u.turno ? (
                                            <Badge
                                                className={COLOR_TURNO[u.turno]}
                                            >
                                                {TURNOS[u.turno]}
                                            </Badge>
                                        ) : (
                                            <span className="text-tinta-3">
                                                —
                                            </span>
                                        )}
                                    </Td>
                                    <Td>
                                        {u.ultimo_acceso_at ? (
                                            <span className="text-grafito">
                                                {cuando(u.ultimo_acceso_at)}
                                            </span>
                                        ) : (
                                            <span className="text-tinta-3">
                                                Nunca
                                            </span>
                                        )}
                                    </Td>
                                    <Td>
                                        <Interruptor
                                            activo={u.activo}
                                            disabled={!editable || yo}
                                            onChange={(activo) =>
                                                router.put(
                                                    config.usuarios.update.url({
                                                        usuario: u.id,
                                                    }),
                                                    { ...datos(u), activo },
                                                    { preserveScroll: true },
                                                )
                                            }
                                        />
                                    </Td>
                                    <Td className="pr-5 text-right whitespace-nowrap">
                                        {editable && (
                                            <span className="inline-flex items-center gap-4">
                                                <BotonIcono
                                                    icono="editar"
                                                    label={`Editar a ${u.name}`}
                                                    onClick={() => setForm(u)}
                                                    className={ACCION_FILA}
                                                />
                                                <BotonIcono
                                                    icono="papelera"
                                                    label={`Eliminar a ${u.name}`}
                                                    onClick={() => setBorrar(u)}
                                                    disabled={yo}
                                                    className={ACCION_FILA}
                                                />
                                            </span>
                                        )}
                                    </Td>
                                </tr>
                            );
                        })}
                        {!lista.length && (
                            <tr>
                                <Td
                                    colSpan={multi ? 7 : 6}
                                    className="text-center text-[13px] text-tinta-2"
                                >
                                    No hay usuarios con estos filtros.
                                </Td>
                            </tr>
                        )}
                    </tbody>
                </Tabla>
                <Pie
                    izquierda={`Mostrando ${plural(lista.length, 'usuario', 'usuarios')}`}
                />
            </Tarjeta>

            {form && (
                <Formulario
                    usuario={form === 'nuevo' ? null : form}
                    roles={roles}
                    depositos={depositos}
                    onCerrar={() => setForm(null)}
                />
            )}
            {borrar && (
                <Confirmar
                    abierto
                    onCerrar={() => setBorrar(null)}
                    titulo={`¿Eliminar a ${borrar.name}?`}
                    texto="Si ya cargó pedidos o producción, queda dado de baja para conservar el historial."
                    accion={config.usuarios.destroy({ usuario: borrar.id })}
                />
            )}
        </>
    );
}
