<?php

namespace App\Models;

use App\Models\Concerns\DelSistema;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property int $id
 * @property string $codigo
 * @property string $nombre
 * @property string|null $descripcion
 * @property string $categoria
 * @property string $unidad
 * @property float|null $stock_minimo
 * @property bool $activo
 */
#[Fillable(['codigo', 'nombre', 'descripcion', 'categoria', 'unidad', 'stock_minimo', 'activo'])]
class Insumo extends Model
{
    use DelSistema;

    protected function casts(): array
    {
        return ['activo' => 'boolean', 'stock_minimo' => 'float'];
    }

    /**
     * Producto terminado en el que se usa. Ninguno: se usa en todos.
     *
     * @return BelongsToMany<Producto, $this>
     */
    public function productos(): BelongsToMany
    {
        return $this->belongsToMany(Producto::class);
    }

    /** @return HasMany<InsumoMovimiento, $this> */
    public function movimientos(): HasMany
    {
        return $this->hasMany(InsumoMovimiento::class);
    }
}
