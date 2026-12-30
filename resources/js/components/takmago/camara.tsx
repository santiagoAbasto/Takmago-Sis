import QrScanner from 'qr-scanner';
import { useEffect, useRef, useState } from 'react';

/**
 * Lee códigos QR con la cámara (la de atrás en el celular). El navegador solo la presta con https o en localhost.
 * Mientras una etiqueta sigue a la vista se avisa una sola vez: hay que sacarla 3 segundos para leerla de nuevo.
 */
export function Camara({ onLeer }: { onLeer: (texto: string) => void }) {
    const video = useRef<HTMLVideoElement>(null);
    const avisar = useRef(onLeer);
    const [error, setError] = useState(false);

    useEffect(() => {
        avisar.current = onLeer;
    });

    useEffect(() => {
        if (!video.current) {
            return;
        }

        let ultimo = '';
        let visto = 0;
        const lector = new QrScanner(
            video.current,
            ({ data }) => {
                const nuevo = data !== ultimo || Date.now() - visto > 3000;
                ultimo = data;
                visto = Date.now();

                if (nuevo) {
                    avisar.current(data);
                }
            },
            {
                preferredCamera: 'environment',
                highlightScanRegion: true,
                returnDetailedScanResult: true,
                maxScansPerSecond: 8,
            },
        );
        lector.start().catch(() => setError(true));

        return () => lector.destroy();
    }, []);

    return error ? (
        <p role="alert" className="text-[14px] leading-5 text-red-700">
            No se pudo abrir la cámara. Dale permiso en el navegador (el candado
            al lado de la dirección) y volvé a intentar.
        </p>
    ) : (
        <video
            ref={video}
            aria-label="Cámara: apuntá al código QR de la etiqueta"
            className="aspect-square w-full max-w-[420px] rounded-xl bg-tinta object-cover sm:aspect-video"
        />
    );
}
