<?php

namespace App\Support;

use App\Enums\Sistema;
use App\Models\EtiquetaConfig;
use App\Models\StockMovimiento;
use BaconQrCode\Common\ErrorCorrectionLevel;
use BaconQrCode\Encoder\Encoder;
use BaconQrCode\Renderer\Image\SvgImageBackEnd;
use BaconQrCode\Renderer\ImageRenderer;
use BaconQrCode\Renderer\RendererStyle\RendererStyle;
use Illuminate\Support\Str;

/**
 * La etiqueta de cada pallet. Qué se imprime, qué lleva el QR y qué la barra se elige por sistema en
 * Configuración → Etiqueta. El número de pallet («285-1») va siempre y siempre al final: es lo que lee Pallets::leer.
 */
final class Etiqueta
{
    /** Lo que se puede prender o apagar en la etiqueta y en el QR. El producto y el número de pallet van siempre. */
    public const DATOS = [
        'dia' => 'Código de día (364)',
        'semana' => 'Semana (S53)',
        'letra' => 'Letra del turno (M, T o N)',
        'texto' => 'Texto libre',
        'hora' => 'Hora',
        'turno' => 'Turno',
        'cantidad' => 'Cantidad',
        'armado_por' => 'Quién armó el pallet',
        'fecha' => 'Fecha',
        'vencimiento' => 'Vencimiento',
    ];

    public const BARRAS = ['dia_pallet' => 'Día y número de pallet (364-285-1)', 'pallet' => 'Solo el número de pallet (285-1)', 'no' => 'Sin código de barras'];

    /** La fecha y el vencimiento arrancan apagados: la etiqueta llega al cliente, que no tiene que ver la fecha (reunión del 23/12). */
    public const INICIAL = [
        'etiqueta' => ['dia', 'semana', 'letra', 'texto', 'hora', 'turno', 'cantidad', 'armado_por'],
        'qr' => ['dia', 'semana', 'texto', 'hora', 'turno', 'cantidad', 'armado_por'],
        'texto' => '',
        'barras' => 'dia_pallet',
        'con_qr' => true,
    ];

    /** Code 39: 5 barras y 4 espacios por carácter, 1 = ancho. Solo lo que lleva un número de pallet; `*` abre y cierra. */
    private const CODE39 = [
        '0' => '000110100', '1' => '100100001', '2' => '001100001', '3' => '101100000', '4' => '000110001', '5' => '100110000',
        '6' => '001110000', '7' => '000100101', '8' => '100100100', '9' => '001100100', '-' => '010000101', '*' => '010010100',
    ];

    /** Un punto de una impresora de 203 dpi (Zebra ZD421): los códigos miden puntos enteros para salir nítidos. */
    private const PUNTO = 0.125;

    /** @return array<string, string> Los datos que tienen sentido en este sistema: el maple no vence. */
    public static function datos(Sistema $sistema): array
    {
        return $sistema->vencimientos() ? self::DATOS : array_diff_key(self::DATOS, ['vencimiento' => 0]);
    }

    /** @return array{etiqueta: list<string>, qr: list<string>, texto: string, barras: string, con_qr: bool} La del sistema actual. */
    public static function config(): array
    {
        return [...self::INICIAL, ...(EtiquetaConfig::query()->first()->datos ?? [])];
    }

    /**
     * Todo lo que se imprime en la etiqueta del pallet número $orden de esta producción.
     *
     * @param  array{etiqueta: list<string>, qr: list<string>, texto: string, barras: string, con_qr: bool}  $config
     * @return array{numero: string, producto: string, encabezado: string, grandes: list<array{texto: string, mm: float}>, detalle: list<string>, armo: string|null, qr: string|null, barras: string|null}
     */
    public static function armar(StockMovimiento $m, int $orden, Sistema $sistema, array $config): array
    {
        $numero = "{$m->id}-{$orden}";
        $turno = $sistema->turnos()[$m->turno ?? ''] ?? '';
        $semana = $m->created_at->format('W');
        $vence = $sistema->vencimientos() ? $m->fecha_produccion->addDays(Sistema::DIAS_VENCIMIENTO)->format('d/m/Y') : '';
        $cantidad = self::cantidad($m, $sistema);
        $imprime = fn (string $dato) => in_array($dato, $config['etiqueta'], true);
        $va = fn (string $dato, string $texto) => $imprime($dato) ? $texto : '';
        $lee = fn (string $dato, string $texto) => in_array($dato, $config['qr'], true) ? $texto : '';
        $juntar = fn (string $union, array $partes) => implode($union, array_filter($partes));

        $grandes = array_values(array_filter([
            $va('dia', $m->codigo_dia),
            $juntar(' · ', [$va('semana', "S{$semana}"), $va('letra', mb_substr($turno, 0, 1)), $va('texto', $config['texto'])]),
        ]));

        return [
            'numero' => $numero,
            'producto' => $m->producto->nombre,
            'encabezado' => $juntar(' · ', [$va('hora', $m->created_at->format('H:i').' hs'), $va('turno', $turno)]),
            // El código de día se lleva el alto; la segunda línea se achica hasta que entra en los 90 mm.
            'grandes' => array_map(fn (string $texto, int $i) => [
                'texto' => $texto,
                'mm' => round(min(count($grandes) === 1 ? 50 : ($i ? 14 : 34), 90 / (0.62 * mb_strlen($texto))), 1),
            ], $grandes, array_keys($grandes)),
            'detalle' => array_values(array_filter([
                ...($imprime('cantidad') ? ['1 pallet', ...$cantidad] : []),
                $va('fecha', 'Fecha: '.$m->created_at->format('d/m/Y')),
                $vence ? $va('vencimiento', "Vence: {$vence}") : '',
            ])),
            'armo' => $imprime('armado_por') ? ($m->armado_por ?? '____________________') : null,
            // Sin tildes: los lectores que escriben como un teclado las cambian por otra cosa.
            'qr' => $config['con_qr'] ? Str::ascii($juntar(' | ', [
                "Takmago {$sistema->nombre()}",
                $m->producto->nombre,
                $lee('dia', "Dia {$m->codigo_dia}"),
                $lee('semana', "Semana {$semana}"),
                $lee('texto', $config['texto']),
                $lee('fecha', 'Fecha '.$m->created_at->format('d/m/Y')),
                $lee('hora', $m->created_at->format('H:i').' hs'),
                $lee('turno', "Turno {$turno}"),
                $lee('cantidad', '1 pallet, '.implode(', ', $cantidad)),
                $lee('armado_por', $m->armado_por ? "Armo {$m->armado_por}" : ''),
                $vence ? $lee('vencimiento', "Vence {$vence}") : '',
                "Pallet {$numero}",
            ])) : null,
            'barras' => match ($config['barras']) {
                'no' => null,
                'pallet' => $numero,
                default => "{$m->codigo_dia}-{$numero}",
            },
        ];
    }

    /** @return list<string> "28 paquetes" y "3.500 unidades". */
    private static function cantidad(StockMovimiento $m, Sistema $sistema): array
    {
        $u = $sistema->unidades();
        $porBulto = max(1, (int) $m->producto->maples_por_cajon);
        $bultos = $u['cuenta'] === 'bulto' ? $m->porPallet() : intdiv($m->porPallet(), $porBulto);

        return array_map(fn (int $n, string $unidad) => number_format($n, 0, ',', '.')." {$unidad}", [$bultos, $bultos * $porBulto], [$u['bulto'][1], $u['unidad'][1]]);
    }

    /** Código de barras de "364-285-1": barra fina de 3 puntos, o de 2 si con 3 no entra en los 90 mm. */
    public static function barras(string $numero, int $alto): string
    {
        $x = 0;
        $barras = '';

        foreach (str_split("*{$numero}*") as $caracter) {
            foreach (str_split(self::CODE39[$caracter]) as $i => $ancho) {
                $ancho = $ancho === '1' ? 3 : 1;
                $barras .= $i % 2 ? '' : "<rect x=\"{$x}\" width=\"{$ancho}\" height=\"1\"/>";
                $x += $ancho;
            }
            $x++;
        }

        $mm = $x * self::PUNTO * ($x * self::PUNTO * 3 > 90 ? 2 : 3);

        return "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 {$x} 1\" width=\"{$mm}mm\" height=\"{$alto}mm\" preserveAspectRatio=\"none\" shape-rendering=\"crispEdges\">{$barras}</svg>";
    }

    /** QR con módulos de 5 puntos, o de 4 cuando lleva tanto texto que taparía al producto. */
    public static function qr(string $texto): string
    {
        $codigo = Encoder::encode($texto, ErrorCorrectionLevel::L());
        $n = $codigo->getMatrix()->getWidth();
        $mm = $n * self::PUNTO * ($n > 53 ? 4 : 5);
        $svg = (new ImageRenderer(new RendererStyle($n * 10, 0), new SvgImageBackEnd))->render($codigo);

        // Sin la declaración XML, para ponerlo dentro del HTML, y con su medida real.
        return (string) preg_replace('/width="\d+" height="\d+"/', "width=\"{$mm}mm\" height=\"{$mm}mm\"", trim(substr($svg, (int) strpos($svg, '<svg'))), 1);
    }
}
