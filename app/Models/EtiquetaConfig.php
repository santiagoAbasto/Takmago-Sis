<?php

namespace App\Models;

use App\Models\Concerns\DelSistema;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * Cómo es la etiqueta de pallet de cada sistema (una fila por sistema). Sin fila vale Etiqueta::INICIAL.
 *
 * @property int $id
 * @property array{etiqueta: list<string>, qr: list<string>, texto: string, barras: string, con_qr: bool} $datos
 */
#[Fillable(['datos'])]
class EtiquetaConfig extends Model
{
    use DelSistema;

    protected function casts(): array
    {
        return ['datos' => 'array'];
    }
}
