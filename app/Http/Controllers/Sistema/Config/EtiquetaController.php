<?php

namespace App\Http\Controllers\Sistema\Config;

use App\Http\Controllers\Controller;
use App\Models\EtiquetaConfig;
use App\Models\Producto;
use App\Models\StockMovimiento;
use App\Support\Etiqueta;
use Illuminate\Contracts\View\View;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/** Qué lleva la etiqueta de pallet de este sistema, su QR y su código de barras. */
class EtiquetaController extends Controller
{
    public function edit(): Response
    {
        return Inertia::render('sistema/config/etiqueta', [
            'config' => Etiqueta::config(),
            'datos' => Etiqueta::datos($this->sistema()),
            'barras' => Etiqueta::BARRAS,
        ]);
    }

    public function update(Request $request): RedirectResponse
    {
        EtiquetaConfig::query()->firstOrNew()->fill(['datos' => $this->validar($request)])->save();
        $this->toast('Etiqueta guardada. Las próximas que imprimas salen así.');

        return back();
    }

    /** La etiqueta con lo que hay en pantalla, sin guardar y con un pallet de ejemplo. */
    public function muestra(Request $request): View
    {
        $producto = Producto::query()->where('activo', true)->where('cajones_por_pallet', '>', 0)->orderBy('orden')->firstOrFail();
        $ejemplo = (new StockMovimiento(['cajones' => $producto->cantidad(1, 0), 'tipo' => 'produccion', 'turno' => 'tarde', 'armado_por' => 'Juan y Pedro', 'fecha_produccion' => Carbon::today()]))
            ->forceFill(['id' => 285, 'created_at' => today()->setTime(14, 35)])->setRelation('producto', $producto);

        return view('etiquetas', [
            'sistema' => $this->sistema()->nombre(),
            'etiquetas' => [Etiqueta::armar($ejemplo, 1, $this->sistema(), $this->validar($request))],
            'muestra' => true,
        ]);
    }

    /** @return array{etiqueta: list<string>, qr: list<string>, texto: string, barras: string, con_qr: bool} */
    private function validar(Request $request): array
    {
        $datos = array_keys(Etiqueta::datos($this->sistema()));
        $data = $request->validate([
            'etiqueta' => ['nullable', 'array'],
            'etiqueta.*' => [Rule::in($datos)],
            'qr' => ['nullable', 'array'],
            'qr.*' => [Rule::in($datos)],
            // Más largo no se lee de lejos.
            'texto' => ['nullable', 'string', 'max:20'],
            'barras' => ['required', Rule::in(array_keys(Etiqueta::BARRAS))],
            'con_qr' => ['required', 'boolean'],
        ]);

        return [
            'etiqueta' => array_values($data['etiqueta'] ?? []),
            'qr' => array_values($data['qr'] ?? []),
            'texto' => $data['texto'] ?? '',
            'barras' => $data['barras'],
            'con_qr' => (bool) $data['con_qr'],
        ];
    }
}
