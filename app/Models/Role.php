<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property int $id
 * @property string $nombre
 * @property array<string, string> $permisos
 * @property bool $es_chofer
 * @property int|null $users_count
 */
#[Fillable(['nombre', 'permisos', 'es_chofer'])]
class Role extends Model
{
    /** Secciones con permiso propio, en el orden de la matriz de Roles. */
    public const SECCIONES = [
        'dashboard' => 'Dashboard',
        'pedidos' => 'Pedidos',
        'hoja_ruta' => 'Hoja de ruta',
        'produccion' => 'Producto terminado',
        'ingreso_insumos' => 'Ingreso insumos',
        'stock' => 'Stock',
        'reporte' => 'Reporte',
        'usuarios' => 'Usuarios',
        'roles' => 'Roles',
        'productos' => 'Productos',
        'clientes' => 'Clientes',
        'depositos' => 'Depósitos',
        'insumos' => 'Insumos',
    ];

    public const NIVELES = ['editar', 'ver', 'ninguno'];

    protected function casts(): array
    {
        return ['permisos' => 'array', 'es_chofer' => 'boolean'];
    }

    /** @return HasMany<User, $this> */
    public function users(): HasMany
    {
        return $this->hasMany(User::class);
    }

    public function nivel(string $seccion): string
    {
        return $this->permisos[$seccion] ?? 'ninguno';
    }

    /** @return array<string, string> */
    public static function todo(string $nivel): array
    {
        return array_fill_keys(array_keys(self::SECCIONES), $nivel);
    }
}
