import type { ComponentProps, Ref } from 'react';
import { useState } from 'react';
import { Icono } from '@/components/takmago/icono';
import { INPUT } from '@/components/takmago/ui';
import { cn } from '@/lib/utils';

export default function PasswordInput({
    className,
    ref,
    conCandado,
    ...props
}: Omit<ComponentProps<'input'>, 'type'> & {
    ref?: Ref<HTMLInputElement>;
    conCandado?: boolean;
}) {
    const [visible, setVisible] = useState(false);

    return (
        <div className="relative">
            {conCandado && (
                <Icono
                    nombre="candado"
                    size={18}
                    className="absolute top-1/2 left-[15px] -translate-y-1/2 text-tinta-3"
                />
            )}
            <input
                type={visible ? 'text' : 'password'}
                className={cn(
                    INPUT,
                    'pr-11',
                    conCandado && 'pl-[42px]',
                    className,
                )}
                ref={ref}
                {...props}
            />
            <button
                type="button"
                onClick={() => setVisible((v) => !v)}
                className="absolute inset-y-0 right-0 flex cursor-pointer items-center px-3.5 text-tinta-3 hover:text-tinta"
                aria-label={
                    visible ? 'Ocultar contraseña' : 'Mostrar contraseña'
                }
                tabIndex={-1}
            >
                <Icono nombre={visible ? 'ojo-cerrado' : 'ojo'} size={18} />
            </button>
        </div>
    );
}
