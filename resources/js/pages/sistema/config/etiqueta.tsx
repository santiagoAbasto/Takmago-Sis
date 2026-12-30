import { Head, useForm, usePage } from '@inertiajs/react';
import {
    Boton,
    Campo,
    Encabezado,
    INPUT,
    Interruptor,
    Lista,
    Tabla,
    Tarjeta,
    TarjetaTitulo,
    Td,
    Th,
} from '@/components/takmago/ui';
import { useSistema } from '@/lib/sistema';
import config from '@/routes/sistema/config';

type Config = {
    etiqueta: string[];
    qr: string[];
    texto: string;
    barras: string;
    con_qr: boolean;
};

type Props = {
    config: Config;
    /** Lo que se puede prender: clave => nombre. */
    datos: Record<string, string>;
    barras: Record<string, string>;
};

/** Con esto el cliente sabe de qué día es la mercadería. */
const CON_FECHA = ['fecha', 'vencimiento'];

export default function EtiquetaConfig({
    config: inicial,
    datos,
    barras,
}: Props) {
    const { auth } = usePage().props;
    const sistema = useSistema();
    const editable = auth.user.permisos.productos === 'editar';
    const { data, setData, put, processing, errors, isDirty } =
        useForm<Config>(inicial);
    const muestraFecha = CON_FECHA.some(
        (d) =>
            data.etiqueta.includes(d) || (data.con_qr && data.qr.includes(d)),
    );
    const casilla = (donde: 'etiqueta' | 'qr', dato: string) => (
        <input
            type="checkbox"
            aria-label={`${datos[dato]} en ${donde === 'qr' ? 'el QR' : 'la etiqueta'}`}
            checked={data[donde].includes(dato)}
            disabled={!editable || (donde === 'qr' && !data.con_qr)}
            onChange={(e) =>
                setData(
                    donde,
                    e.target.checked
                        ? [...data[donde], dato]
                        : data[donde].filter((d) => d !== dato),
                )
            }
            className="size-5 cursor-pointer accent-verde disabled:cursor-default"
        />
    );

    return (
        <>
            <Head title="Etiqueta" />
            <Encabezado
                migas={[
                    { label: 'Configuración', href: config.index.url() },
                    { label: 'Etiqueta' },
                ]}
                volver={config.index.url()}
                titulo={`Etiqueta de ${sistema.nombre}`}
                bajada="Elegí qué se imprime en la etiqueta de cada pallet y qué se lee al escanearla."
                acciones={
                    editable && (
                        <Boton
                            icono="check"
                            disabled={processing || !isDirty}
                            onClick={() =>
                                put(config.etiqueta.update.url(), {
                                    preserveScroll: true,
                                })
                            }
                        >
                            Guardar cambios
                        </Boton>
                    )
                }
            />

            <div className="mt-6 grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_440px]">
                <div className="space-y-6">
                    {muestraFecha && (
                        <p
                            role="status"
                            className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-[14px] leading-5 text-amber-900"
                        >
                            <b>El cliente va a poder ver la fecha.</b> La
                            etiqueta viaja con el pallet y el QR lo lee
                            cualquier celular.
                        </p>
                    )}
                    <Tarjeta>
                        <TarjetaTitulo
                            titulo="Qué lleva"
                            bajada="El producto y el número de pallet van siempre: con ese número el sistema reconoce el pallet."
                        />
                        <Tabla>
                            <thead>
                                <tr>
                                    <Th>Dato</Th>
                                    <Th className="w-[140px] text-center">
                                        Se imprime
                                    </Th>
                                    <Th className="w-[140px] text-center">
                                        Va en el QR
                                    </Th>
                                </tr>
                            </thead>
                            <tbody>
                                {Object.entries(datos).map(([dato, nombre]) => (
                                    <tr key={dato}>
                                        <Td className="font-medium">
                                            {nombre}
                                        </Td>
                                        <Td className="text-center">
                                            {casilla('etiqueta', dato)}
                                        </Td>
                                        <Td className="text-center">
                                            {/* La letra es para leerla de lejos; el QR ya dice el turno. */}
                                            {dato === 'letra'
                                                ? '—'
                                                : casilla('qr', dato)}
                                        </Td>
                                    </tr>
                                ))}
                            </tbody>
                        </Tabla>
                    </Tarjeta>
                    <Tarjeta className="space-y-5 p-4 sm:p-6">
                        <Campo
                            label="Texto libre (sale en la segunda línea, hasta 20 letras)"
                            error={errors.texto}
                        >
                            <input
                                value={data.texto}
                                maxLength={20}
                                disabled={!editable}
                                placeholder="Ej.: LÍNEA 2"
                                onChange={(e) =>
                                    setData('texto', e.target.value)
                                }
                                className={INPUT}
                            />
                        </Campo>
                        <Campo label="Código de barras" error={errors.barras}>
                            <Lista
                                value={data.barras}
                                disabled={!editable}
                                onChange={(e) =>
                                    setData('barras', e.target.value)
                                }
                            >
                                {Object.entries(barras).map(([v, l]) => (
                                    <option key={v} value={v}>
                                        {l}
                                    </option>
                                ))}
                            </Lista>
                        </Campo>
                        <Interruptor
                            activo={data.con_qr}
                            disabled={!editable}
                            onChange={(v) => setData('con_qr', v)}
                            label="Imprimir el código QR (es el que lee el celular)"
                        />
                        {!data.con_qr && data.barras === 'no' && (
                            <p className="text-[13px] leading-[17px] text-amber-900">
                                Sin QR ni barra no se puede escanear: habría que
                                escribir el número de pallet a mano.
                            </p>
                        )}
                    </Tarjeta>
                </div>
                <Tarjeta>
                    <TarjetaTitulo
                        titulo="Así sale"
                        bajada="Con un pallet de ejemplo, a tamaño real (10 × 15 cm)."
                    />
                    <iframe
                        title="Vista previa de la etiqueta"
                        src={config.etiqueta.muestra.url({}, { query: data })}
                        className="h-[800px] w-full border-t border-linea"
                    />
                </Tarjeta>
            </div>
        </>
    );
}
