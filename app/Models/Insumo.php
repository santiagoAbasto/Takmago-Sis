<?php

namespace App\Models;

use App\Models\Concerns\DelSistema;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

/**
 * @property int $id
 * @property string $codigo
 * @property string $nombre
 * @property string|null $descripcion
 * @property string $categoria
 * @property string $unidad
 * @property float|null $stock_minimo
 * @property bool $activo
 * @property bool $descuento_automatico
 */
#[Fillable(['codigo', 'nombre', 'descripcion', 'categoria', 'unidad', 'stock_minimo', 'activo', 'descuento_automatico'])]
class Insumo extends Model
{
    use DelSistema;

    protected function casts(): array
    {
        return ['activo' => 'boolean', 'descuento_automatico' => 'boolean', 'stock_minimo' => 'float'];
    }

    /**
     * Código libre armado con el nombre: las tres primeras letras si es una palabra ("Cartón" → CAR), o la
     * inicial de cada palabra con los números enteros si son varias ("Bolsas R17 chicas" → BR17C). Si ya
     * existe en el sistema se le agrega un número (CAR2, CAR3...).
     */
    public static function codigoPara(string $nombre): string
    {
        $palabras = array_values(array_filter(preg_split('/[^A-Z0-9]+/', Str::upper(Str::ascii($nombre))) ?: []));
        $base = match (count($palabras)) {
            0 => 'INS',
            1 => substr($palabras[0], 0, 3),
            default => implode('', array_map(
                fn (string $p) => preg_match('/\d+/', $p, $n) ? ($p[0] === $n[0][0] ? $n[0] : $p[0].$n[0]) : $p[0],
                $palabras,
            )),
        };
        $base = substr($base, 0, 8);
        $codigo = $base;

        for ($i = 2; static::query()->where('codigo', $codigo)->exists(); $i++) {
            $codigo = $base.$i;
        }

        return $codigo;
    }

    /**
     * Producto terminado en el que se usa (ninguno: se usa en todos), con cuánto lleva por pallet (por_pallet).
     *
     * @return BelongsToMany<Producto, $this>
     */
    public function productos(): BelongsToMany
    {
        return $this->belongsToMany(Producto::class)->withPivot('por_pallet');
    }

    /** @return HasMany<InsumoMovimiento, $this> */
    public function movimientos(): HasMany
    {
        return $this->hasMany(InsumoMovimiento::class);
    }
}
