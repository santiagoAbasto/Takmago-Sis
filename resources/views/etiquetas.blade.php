{{-- Una etiqueta de 10 × 15 cm por pallet. Llega al cliente: la fecha solo sale si la prenden en Configuración → Etiqueta. --}}
<!DOCTYPE html>
<html lang="es">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Etiquetas</title>
        <style>
            /* Sin margen, el navegador no agrega su encabezado, que trae la fecha. */
            @page { size: 100mm 150mm; margin: 0; }
            * { box-sizing: border-box; margin: 0; }
            body { font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; }
            .etiqueta { width: 100mm; height: 150mm; padding: 5mm; display: flex; flex-direction: column; overflow: hidden; break-after: page; }
            .etiqueta:last-of-type { break-after: auto; }
            .fila { display: flex; justify-content: space-between; align-items: flex-end; gap: 3mm; }
            .sistema { font-size: 6mm; font-weight: 700; text-transform: uppercase; }
            .hora { font-size: 5mm; font-weight: 700; white-space: nowrap; }
            .grandes { margin: 2mm 0; border-block: 0.75mm solid #000; }
            .grandes p { font-weight: 700; line-height: 0.86; text-align: center; white-space: nowrap; }
            .grandes p + p { line-height: 1.04; border-top: 0.375mm solid #000; }
            .producto { font-size: 9mm; line-height: 10mm; font-weight: 700; overflow-wrap: anywhere; }
            .detalle { font-size: 5mm; line-height: 6.5mm; margin-top: 1.5mm; }
            .detalle p:first-child { font-weight: 700; }
            .armo { font-size: 5mm; line-height: 6mm; margin-top: 2mm; overflow-wrap: anywhere; }
            .qr { flex: none; }
            .qr svg { display: block; }
            .barras { margin-top: auto; text-align: center; }
            .barras svg { display: block; margin: 0 auto 1mm; }
            .barras p { font-size: 5mm; font-weight: 700; }
            .lectura { display: none; }
            @media screen {
                body { background: #e5e5e5; padding: 24px; }
                .etiqueta { background: #fff; margin: 0 auto 24px; }
                .lectura { display: block; width: 100mm; margin: 0 auto; font-size: 13px; line-height: 18px; overflow-wrap: anywhere; }
                .lectura p + p { margin-top: 8px; }
            }
        </style>
    </head>
    <body>
        @foreach ($etiquetas as $e)
            <section class="etiqueta">
                <div class="fila">
                    <p class="sistema">{{ $sistema }}</p>
                    <p class="hora">{{ $e['encabezado'] }}</p>
                </div>
                @if ($e['grandes'])
                    <div class="grandes">
                        @foreach ($e['grandes'] as $linea)
                            <p style="font-size: {{ $linea['mm'] }}mm">{{ $linea['texto'] }}</p>
                        @endforeach
                    </div>
                @endif
                <div class="fila" style="align-items: flex-start">
                    <div>
                        <p class="producto">{{ $e['producto'] }}</p>
                        <div class="detalle">
                            @foreach ($e['detalle'] as $dato)
                                <p>{{ $dato }}</p>
                            @endforeach
                        </div>
                    </div>
                    @if ($e['qr'])
                        <div class="qr">{!! App\Support\Etiqueta::qr($e['qr']) !!}</div>
                    @endif
                </div>
                @if ($e['armo'])
                    <p class="armo">Armó: <strong>{{ $e['armo'] }}</strong></p>
                @endif
                <div class="barras">
                    @if ($e['barras'])
                        {!! App\Support\Etiqueta::barras($e['barras'], 15) !!}
                    @endif
                    <p>Pallet {{ $e['numero'] }}</p>
                </div>
            </section>
        @endforeach
        @if ($muestra ?? false)
            <div class="lectura">
                @if ($etiquetas[0]['qr'])
                    <p><strong>Al escanear el QR se lee:</strong> {{ $etiquetas[0]['qr'] }}</p>
                @endif
                @if ($etiquetas[0]['barras'])
                    <p><strong>Al escanear la barra se lee:</strong> {{ $etiquetas[0]['barras'] }}</p>
                @endif
            </div>
        @else
            <script>addEventListener('load', () => print());</script>
        @endif
    </body>
</html>
