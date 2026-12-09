import { Form, Head, usePage } from '@inertiajs/react';
import ProfileController from '@/actions/App/Http/Controllers/Settings/ProfileController';
import { Boton, Campo, INPUT } from '@/components/takmago/ui';

export default function Profile() {
    const { auth } = usePage().props;

    return (
        <>
            <Head title="Mi perfil" />
            <Form
                {...ProfileController.update.form()}
                options={{ preserveScroll: true }}
                className="space-y-5"
            >
                {({ processing, errors }) => (
                    <>
                        <Campo label="Nombre" error={errors.name}>
                            <input
                                name="name"
                                defaultValue={auth.user.name}
                                required
                                autoComplete="name"
                                className={INPUT}
                            />
                        </Campo>
                        <Campo label="Correo" error={errors.email}>
                            <input
                                type="email"
                                name="email"
                                defaultValue={auth.user.email}
                                required
                                autoComplete="username"
                                className={INPUT}
                            />
                        </Campo>
                        <Boton type="submit" disabled={processing}>
                            Guardar cambios
                        </Boton>
                    </>
                )}
            </Form>
        </>
    );
}
