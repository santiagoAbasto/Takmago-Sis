<?php

namespace App\Models;

use App\Enums\Sistema;
use App\Models\Concerns\DelSistema;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

/**
 * @property int $id
 * @property string $codigo
 * @property string $nombre
 * @property string|null $descripcion
 * @property string $categoria categoría (Avícola) o color del maple (Recyclamen)
 * @property string|null $medida medida del maple (Recyclamen): R17, R13
 * @property int|null $cajones_por_pallet bultos por pallet: cajones (Avícola) o paquetes (Recyclamen)
 * @property int|null $maples_por_cajon unidades por bulto: maples por cajón (Avícola) o maples por paquete (Recyclamen)
 * @property int|null $stock_minimo en bultos: por debajo avisa que hay que reponer (null: no avisa)
 * @property int $orden
 * @property bool $activo
 */
#[Fillable(['codigo', 'nombre', 'descripcion', 'categoria', 'medida', 'cajones_por_pallet', 'maples_por_cajon', 'stock_minimo', 'orden', 'activo'])]
class Producto extends Model
{
    use DelSistema;

    /**
     * Pallets + bultos + unidades sueltas, llevado a la unidad en la que se cuenta el stock del sistema
     * (cajones en Avícola, unidades en Recyclamen). Las unidades sueltas no cuentan cuando se cuenta en bultos.
     */
    public function cantidad(int $pallets, int $bultos, int $unidades = 0): int
    {
        $bultos += $pallets * (int) $this->cajones_por_pallet;

        return ($this->sistema ?? Sistema::Avicola)->unidades()['cuenta'] === 'bulto'
            ? $bultos
            : $bultos * (int) $this->maples_por_cajon + $unidades;
    }

    /** @return BelongsToMany<Insumo, $this> */
    public function insumos(): BelongsToMany
    {
        return $this->belongsToMany(Insumo::class)->withPivot('por_pallet');
    }

    protected function casts(): array
    {
        return ['activo' => 'boolean', 'cajones_por_pallet' => 'integer', 'maples_por_cajon' => 'integer', 'stock_minimo' => 'integer'];
    }
}
