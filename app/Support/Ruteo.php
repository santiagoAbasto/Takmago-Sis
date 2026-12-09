<?php

namespace App\Support;

use App\Models\HojaRuta;
use App\Models\Pedido;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Recorrido por calles de una hoja de ruta: depósito → clientes en el orden de entrega → vuelta al depósito.
 *
 * Se le pide a un motor OSRM (config services.ruteo) la ruta en auto que pasa por cada parada y por los desvíos
 * que se marcaron arrastrando la línea en el mapa. Si el motor no responde, se estima en línea recta
 * (distancia × 1,3 a 50 km/h), así la hoja de ruta siempre tiene recorrido y horarios.
 *
 * Se guarda en hojas_ruta.ruta:
 *  - paradas: el pedido de cada punto (null = depósito, al salir y al volver);
 *  - tramos: metros y segundos de cada parada a la siguiente (el último es la vuelta);
 *  - geometria: la línea a dibujar, [lat, lng];
 *  - cortes: en qué punto de la geometría queda cada parada (de ahí salen los tramos al arrastrar la línea);
 *  - motor: 'osrm' o 'recta'.
 */
final class Ruteo
{
    private const FACTOR_RECTA = 1.3;

    private const KMH_RECTA = 50;

    public static function calcular(HojaRuta $hoja): void
    {
        $hoja->loadMissing('deposito');
        $pedidos = $hoja->pedidos()->with('cliente:id,lat,lng')->get()
            ->filter(fn (Pedido $p) => $p->cliente->lat !== null && $p->cliente->lng !== null)->values();
        $deposito = $hoja->deposito;

        if ($deposito->lat === null || $deposito->lng === null || $pedidos->isEmpty()) {
            $hoja->update(['ruta' => null]);

            return;
        }

        $paradas = [
            ['pedido' => null, 'lat' => (float) $deposito->lat, 'lng' => (float) $deposito->lng],
            ...$pedidos->map(fn (Pedido $p) => ['pedido' => $p->id, 'lat' => (float) $p->cliente->lat, 'lng' => (float) $p->cliente->lng]),
            ['pedido' => null, 'lat' => (float) $deposito->lat, 'lng' => (float) $deposito->lng],
        ];

        // Los desvíos de tramos que ya no existen (se sacó una parada) no se usan.
        $desvios = array_values(array_filter($hoja->desvios ?? [], fn ($d) => $d['tramo'] < count($paradas) - 1));

        $ruta = self::osrm($paradas, $desvios) ?? self::recta($paradas, $desvios);
        $hoja->update(['ruta' => $ruta, 'desvios' => $desvios ?: null]);
    }

    /**
     * Los puntos en orden: cada parada seguida de los desvíos de su tramo. Marca qué índice es una parada.
     *
     * @param  list<array{pedido: int|null, lat: float, lng: float}>  $paradas
     * @param  list<array{tramo: int, lat: float, lng: float}>  $desvios
     * @return list<array{lat: float, lng: float, parada: bool}>
     */
    private static function puntos(array $paradas, array $desvios): array
    {
        $puntos = [];

        foreach ($paradas as $i => $p) {
            $puntos[] = ['lat' => $p['lat'], 'lng' => $p['lng'], 'parada' => true];

            foreach ($desvios as $d) {
                if ($d['tramo'] === $i && $i < count($paradas) - 1) {
                    $puntos[] = ['lat' => (float) $d['lat'], 'lng' => (float) $d['lng'], 'parada' => false];
                }
            }
        }

        return $puntos;
    }

    /**
     * @param  list<array{pedido: int|null, lat: float, lng: float}>  $paradas
     * @param  list<array{tramo: int, lat: float, lng: float}>  $desvios
     * @return array<string, mixed>|null
     */
    private static function osrm(array $paradas, array $desvios): ?array
    {
        $url = rtrim((string) config('services.ruteo.url'), '/');

        if ($url === '') {
            return null;
        }

        $puntos = self::puntos($paradas, $desvios);
        $coordenadas = implode(';', array_map(fn ($p) => round($p['lng'], 6).','.round($p['lat'], 6), $puntos));

        try {
            $respuesta = Http::timeout(config('services.ruteo.timeout', 8))->acceptJson()
                ->get("{$url}/route/v1/".config('services.ruteo.perfil', 'driving')."/{$coordenadas}", [
                    'overview' => 'full', 'geometries' => 'geojson', 'steps' => 'false',
                ]);

            if (! $respuesta->ok() || $respuesta->json('code') !== 'Ok') {
                Log::warning('Ruteo: el motor no devolvió recorrido.', ['status' => $respuesta->status(), 'code' => $respuesta->json('code')]);

                return null;
            }

            $geometria = array_values(array_map(fn ($c) => [round((float) $c[1], 6), round((float) $c[0], 6)], $respuesta->json('routes.0.geometry.coordinates', [])));
            $legs = $respuesta->json('routes.0.legs', []);
            $snaps = array_map(fn ($w) => [(float) $w['location'][1], (float) $w['location'][0]], $respuesta->json('waypoints', []));
        } catch (Throwable $e) {
            Log::warning('Ruteo: no se pudo consultar el motor.', ['error' => $e->getMessage()]);

            return null;
        }

        if (count($legs) !== count($puntos) - 1 || count($geometria) < 2) {
            return null;
        }

        // Un tramo de parada a parada suma los legs que lo forman (los desvíos lo parten en varios).
        $tramos = [];
        $cortes = [0];
        $desde = 0;

        foreach ($puntos as $i => $p) {
            if ($i === 0 || ! $p['parada']) {
                continue;
            }

            $legsDelTramo = array_slice($legs, $desde, $i - $desde);
            $tramos[] = [
                'metros' => (int) round(array_sum(array_column($legsDelTramo, 'distance'))),
                'segundos' => (int) round(array_sum(array_column($legsDelTramo, 'duration'))),
            ];
            $cortes[] = self::masCercano($geometria, $snaps[$i] ?? [$p['lat'], $p['lng']], end($cortes));
            $desde = $i;
        }

        $cortes[count($cortes) - 1] = count($geometria) - 1;

        return self::ruta($paradas, $tramos, $geometria, $cortes, 'osrm');
    }

    /**
     * @param  list<array{pedido: int|null, lat: float, lng: float}>  $paradas
     * @param  list<array{tramo: int, lat: float, lng: float}>  $desvios
     * @return array<string, mixed>
     */
    private static function recta(array $paradas, array $desvios): array
    {
        $geometria = [];
        $cortes = [];
        $tramos = [];
        $metros = 0.0;
        $anterior = null;

        foreach (self::puntos($paradas, $desvios) as $p) {
            if ($anterior) {
                $metros += self::metros($anterior, [$p['lat'], $p['lng']]) * self::FACTOR_RECTA;
            }

            if ($p['parada']) {
                if ($geometria) {
                    $tramos[] = ['metros' => (int) round($metros), 'segundos' => (int) round($metros / (self::KMH_RECTA / 3.6))];
                }

                $cortes[] = count($geometria);
                $metros = 0.0;
            }

            $geometria[] = [$p['lat'], $p['lng']];
            $anterior = [$p['lat'], $p['lng']];
        }

        return self::ruta($paradas, $tramos, $geometria, $cortes, 'recta');
    }

    /**
     * @param  list<array{pedido: int|null, lat: float, lng: float}>  $paradas
     * @param  list<array{metros: int, segundos: int}>  $tramos
     * @param  list<array{float, float}>  $geometria
     * @param  list<int>  $cortes
     * @return array<string, mixed>
     */
    private static function ruta(array $paradas, array $tramos, array $geometria, array $cortes, string $motor): array
    {
        return [
            'paradas' => array_column($paradas, 'pedido'),
            'tramos' => $tramos,
            'geometria' => $geometria,
            'cortes' => $cortes,
            'motor' => $motor,
            'calculada' => now()->toIso8601String(),
        ];
    }

    /**
     * Índice de la geometría donde queda una parada, buscando hacia adelante desde $desde. La geometría de OSRM
     * pasa exactamente por cada parada ya ajustada a la calle: vale el primer punto que coincide (así una parada
     * cerca del depósito no se confunde con la vuelta). Si ninguno coincide, el más cercano.
     *
     * @param  list<array{float, float}>  $geometria
     * @param  array{float, float}  $punto
     */
    private static function masCercano(array $geometria, array $punto, int $desde): int
    {
        $mejor = $desde;
        $distancia = INF;

        for ($i = $desde, $n = count($geometria); $i < $n; $i++) {
            $d = ($geometria[$i][0] - $punto[0]) ** 2 + ($geometria[$i][1] - $punto[1]) ** 2;

            if ($d < 1e-10) {
                return $i;
            }

            if ($d < $distancia) {
                [$mejor, $distancia] = [$i, $d];
            }
        }

        return $mejor;
    }

    /**
     * Distancia en línea recta (haversine).
     *
     * @param  array{float, float}  $a
     * @param  array{float, float}  $b
     */
    private static function metros(array $a, array $b): float
    {
        $rad = M_PI / 180;
        $h = sin(($b[0] - $a[0]) * $rad / 2) ** 2 + cos($a[0] * $rad) * cos($b[0] * $rad) * sin(($b[1] - $a[1]) * $rad / 2) ** 2;

        return 2 * 6371000 * asin(min(1, sqrt($h)));
    }
}
