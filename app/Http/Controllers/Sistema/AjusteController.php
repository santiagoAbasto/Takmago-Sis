<?php

namespace App\Http\Controllers\Sistema;

use App\Http\Controllers\Controller;
use App\Support\Ajustes;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** Listado de ajustes manuales de stock, para ver qué artículo se corrige seguido y por qué. */
class AjusteController extends Controller
{
    public function index(Request $request): Response
    {
        [$desde, $hasta] = $this->periodo($request);

        return Inertia::render('sistema/ajustes', [
            'filtros' => ['desde' => $desde->toDateString(), 'hasta' => $hasta->toDateString()],
            'ajustes' => Ajustes::entre($desde, $hasta),
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        [$desde, $hasta] = $this->periodo($request);
        $u = $this->sistema()->unidadDeConteo();

        return $this->csv("ajustes-{$desde->toDateString()}-{$hasta->toDateString()}.csv",
            ['Fecha', 'Hora', 'Tipo', 'Código', 'Artículo', 'Depósito', 'Lote', 'Antes', 'Después', 'Diferencia', 'Unidad', 'Motivo', 'Quién'],
            array_map(fn ($a) => [Carbon::parse($a['fecha'])->format('d/m/Y'), Carbon::parse($a['fecha'])->format('H:i'),
                $a['tipo'] === 'producto' ? 'Producto' : 'Insumo', $a['codigo'], $a['nombre'], $a['deposito'],
                $a['lote'] ? Carbon::parse($a['lote'])->format('d/m/Y') : '',
                $a['antes'], $a['antes'] === null ? null : round($a['antes'] + $a['cambio'], 2), $a['cambio'],
                $a['unidad'] ?? $u, $a['motivo'], $a['usuario'] ?? 'Sistema'], Ajustes::entre($desde, $hasta)));
    }

    /** @return array{Carbon, Carbon} los últimos 30 días si no se elige otro período */
    private function periodo(Request $request): array
    {
        $f = $request->validate(['desde' => ['nullable', 'date'], 'hasta' => ['nullable', 'date']]);
        $hasta = Carbon::parse($f['hasta'] ?? Carbon::today());

        return [Carbon::parse($f['desde'] ?? $hasta->copy()->subDays(29))->min($hasta), $hasta];
    }
}
