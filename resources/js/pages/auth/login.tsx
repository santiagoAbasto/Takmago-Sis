import { Form, Head } from '@inertiajs/react';
import { useState } from 'react';
import PasswordInput from '@/components/password-input';
import { Icono } from '@/components/takmago/icono';
import type { NombreIcono } from '@/components/takmago/icono';
import { INPUT } from '@/components/takmago/ui';
import { Logo } from '@/layouts/takmago-layout';
import { store } from '@/routes/login';
import { request } from '@/routes/password';

const BENEFICIOS: [NombreIcono, string][] = [
    ['stock', 'Stock por fecha y por producto'],
    ['pedidos', 'Pedidos de cada cliente en un solo lugar'],
];

export default function Login({
    status,
    canResetPassword,
}: {
    status?: string;
    canResetPassword: boolean;
}) {
    const [ayuda, setAyuda] = useState(false);

    return (
        <>
            <Head title="Iniciar sesión" />
            <div className="grid min-h-screen bg-white lg:grid-cols-2">
                <aside className="relative hidden overflow-hidden bg-verde-oscuro text-white lg:flex lg:flex-col lg:justify-center lg:px-[120px] lg:pt-[121px] lg:pb-[83px]">
                    <span className="absolute inset-x-0 top-0 h-1.5 bg-verde" />
                    <span className="absolute -top-[190px] -left-[190px] size-[380px] rounded-full border border-white/10" />
                    <span className="absolute -bottom-[460px] left-[54%] size-[760px] rounded-full border-[110px] border-verde" />
                    <div className="relative max-w-[518px]">
                        <p className="text-[13px] leading-[18px] font-semibold tracking-[0.1em] text-[#7cc78f] uppercase">
                            Sistema de stock y pedidos
                        </p>
                        <h1 className="mt-6 text-[56px] leading-[64px] font-bold">
                            Stock y pedidos, siempre al día.
                        </h1>
                        <p className="mt-6 text-[18px] leading-7 text-[#b9ccbf]">
                            Registrá el stock por fecha, armá los pedidos de
                            cada cliente y seguí todo el galpón desde un solo
                            lugar.
                        </p>
                        <ul className="mt-10 space-y-4">
                            {BENEFICIOS.map(([icono, texto]) => (
                                <li
                                    key={texto}
                                    className="flex items-center gap-4 text-[17px] leading-[23px] font-medium"
                                >
                                    <span className="inline-flex size-11 items-center justify-center rounded-[10px] bg-verde">
                                        <Icono nombre={icono} size={20} />
                                    </span>
                                    {texto}
                                </li>
                            ))}
                        </ul>
                    </div>
                    <p className="absolute bottom-[64px] left-[120px] text-[14px] leading-[19px] text-[#b9ccbf]">
                        © {new Date().getFullYear()} Takmago
                    </p>
                </aside>

                <main className="flex items-center justify-center px-6 py-12">
                    <div className="w-full max-w-[440px]">
                        <Logo className="h-[53px]" />
                        <h2 className="mt-8 text-[36px] leading-[44px] font-bold text-tinta">
                            Iniciar sesión
                        </h2>
                        <p className="mt-2 text-[16px] leading-[22px] text-tinta-2">
                            Ingresá tu usuario y contraseña para acceder al
                            sistema.
                        </p>

                        {status && (
                            <p className="mt-4 rounded-lg bg-verde-50 px-4 py-3 text-[14px] text-verde">
                                {status}
                            </p>
                        )}

                        <Form
                            {...store.form()}
                            resetOnSuccess={['password']}
                            className="mt-8"
                        >
                            {({ processing, errors }) => (
                                <>
                                    <label className="block">
                                        <span className="mb-2 block text-[14px] leading-[19px] font-medium text-tinta">
                                            Usuario
                                        </span>
                                        <span className="relative block">
                                            <Icono
                                                nombre="usuario"
                                                size={18}
                                                className="absolute top-1/2 left-[15px] -translate-y-1/2 text-tinta-3"
                                            />
                                            <input
                                                name="email"
                                                type="email"
                                                required
                                                autoFocus
                                                autoComplete="username"
                                                placeholder="Ingresá tu usuario"
                                                className={`${INPUT} h-12 pl-[42px] text-[15px]`}
                                            />
                                        </span>
                                    </label>
                                    {errors.email && (
                                        <p className="mt-1.5 text-[13px] text-red-700">
                                            {errors.email}
                                        </p>
                                    )}

                                    <label className="mt-5 block">
                                        <span className="mb-2 block text-[14px] leading-[19px] font-medium text-tinta">
                                            Contraseña
                                        </span>
                                        <PasswordInput
                                            name="password"
                                            required
                                            conCandado
                                            autoComplete="current-password"
                                            placeholder="Ingresá tu contraseña"
                                            className="h-12 text-[15px]"
                                        />
                                    </label>
                                    {errors.password && (
                                        <p className="mt-1.5 text-[13px] text-red-700">
                                            {errors.password}
                                        </p>
                                    )}

                                    <div className="mt-6 flex items-center justify-between text-[14px] leading-[19px]">
                                        <label className="flex cursor-pointer items-center gap-2 text-grafito">
                                            <input
                                                type="checkbox"
                                                name="remember"
                                                className="size-[18px] rounded border-borde accent-verde"
                                            />
                                            Recordarme
                                        </label>
                                        {canResetPassword && (
                                            <a
                                                href={request.url()}
                                                className="font-semibold text-verde hover:underline"
                                            >
                                                ¿Olvidaste tu contraseña?
                                            </a>
                                        )}
                                    </div>

                                    <button
                                        type="submit"
                                        disabled={processing}
                                        className="mt-6 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-verde text-[15px] leading-5 font-semibold text-white shadow-[0_6px_16px_-4px_rgba(46,133,64,0.25)] hover:bg-[#276f36] disabled:opacity-60"
                                    >
                                        {processing
                                            ? 'Ingresando…'
                                            : 'Ingresar'}
                                        <Icono
                                            nombre="flecha-derecha"
                                            size={18}
                                        />
                                    </button>
                                </>
                            )}
                        </Form>

                        <div className="mt-6 border-t border-linea pt-6 text-center text-[13px] leading-[18px] text-tinta-2">
                            {ayuda ? (
                                'El administrador puede cambiarte la contraseña desde Configuración › Usuarios.'
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => setAyuda(true)}
                                    className="cursor-pointer hover:text-tinta"
                                >
                                    ¿Problemas para ingresar? Contactá al
                                    administrador del sistema.
                                </button>
                            )}
                        </div>
                    </div>
                </main>
            </div>
        </>
    );
}
