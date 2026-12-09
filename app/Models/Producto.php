<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * @property int $id
 * @property string $codigo
 * @property string $nombre
 * @property string|null $descripcion
 * @property string $categoria
 * @property int|null $cajones_por_pallet
 * @property int|null $maples_por_cajon
 * @property int $orden
 * @property bool $activo
 */
#[Fillable(['codigo', 'nombre', 'descripcion', 'categoria', 'cajones_por_pallet', 'maples_por_cajon', 'orden', 'activo'])]
class Producto extends Model
{
    public const CATEGORIAS = ['blanco' => 'Blanco', 'color' => 'Color', 'estuche' => 'Estuche', 'descarte' => 'Descarte'];

    protected function casts(): array
    {
        return ['activo' => 'boolean', 'cajones_por_pallet' => 'integer', 'maples_por_cajon' => 'integer'];
    }
}
