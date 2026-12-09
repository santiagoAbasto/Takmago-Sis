import { Form, Head } from '@inertiajs/react';
import SecurityController from '@/actions/App/Http/Controllers/Settings/SecurityController';
import PasswordInput from '@/components/password-input';
import { Boton, Campo } from '@/components/takmago/ui';

export default function Security({ passwordRules }: { passwordRules: string }) {
    return (
        <>
            <Head title="Contraseña" />
            <Form
                {...SecurityController.update.form()}
                options={{ preserveScroll: true }}
                resetOnError={[
                    'password',
                    'password_confirmation',
                    'current_password',
                ]}
                resetOnSuccess
                className="space-y-5"
            >
                {({ processing, errors }) => (
                    <>
                        <Campo
                            label="Contraseña actual"
                            error={errors.current_password}
                        >
                            <PasswordInput
                                name="current_password"
                                autoComplete="current-password"
                            />
                        </Campo>
                        <Campo label="Contraseña nueva" error={errors.password}>
                            <PasswordInput
                                name="password"
                                autoComplete="new-password"
                                passwordrules={passwordRules}
                            />
                        </Campo>
                        <Campo
                            label="Repetir contraseña nueva"
                            error={errors.password_confirmation}
                        >
                            <PasswordInput
                                name="password_confirmation"
                                autoComplete="new-password"
                            />
                        </Campo>
                        <Boton type="submit" disabled={processing}>
                            Cambiar contraseña
                        </Boton>
                    </>
                )}
            </Form>
        </>
    );
}
