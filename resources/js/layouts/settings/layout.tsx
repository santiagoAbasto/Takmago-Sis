import type { PropsWithChildren } from 'react';
import { Encabezado, Solapas, Tarjeta } from '@/components/takmago/ui';
import { useCurrentUrl } from '@/hooks/use-current-url';
import { edit } from '@/routes/profile';
import { edit as editSecurity } from '@/routes/security';

export default function SettingsLayout({ children }: PropsWithChildren) {
    const { isCurrentOrParentUrl } = useCurrentUrl();

    return (
        <>
            <Encabezado
                titulo="Mi cuenta"
                bajada="Tus datos y tu contraseña para entrar al sistema"
            />
            <Solapas
                items={[
                    {
                        label: 'Perfil',
                        href: edit.url(),
                        activa: isCurrentOrParentUrl(edit()),
                    },
                    {
                        label: 'Contraseña',
                        href: editSecurity.url(),
                        activa: isCurrentOrParentUrl(editSecurity()),
                    },
                ]}
            />
            <Tarjeta className="mt-6 max-w-[640px] p-6">{children}</Tarjeta>
        </>
    );
}
