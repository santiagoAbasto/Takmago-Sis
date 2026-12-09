<?php

namespace App\Models;

use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property string $name
 * @property string $email
 * @property Carbon|null $email_verified_at
 * @property string $password
 * @property string|null $two_factor_secret
 * @property string|null $two_factor_recovery_codes
 * @property Carbon|null $two_factor_confirmed_at
 * @property string|null $remember_token
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 * @property int|null $role_id
 * @property int|null $deposito_id
 * @property string|null $turno
 * @property bool $activo
 * @property Carbon|null $ultimo_acceso_at
 * @property-read Role|null $role
 * @property-read Deposito|null $deposito
 */
#[Fillable(['name', 'email', 'password', 'role_id', 'deposito_id', 'turno', 'activo', 'ultimo_acceso_at'])]
#[Hidden(['password', 'two_factor_secret', 'two_factor_recovery_codes', 'remember_token'])]
class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasFactory, Notifiable;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'activo' => 'boolean',
            'ultimo_acceso_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<Role, $this> */
    public function role(): BelongsTo
    {
        return $this->belongsTo(Role::class);
    }

    /** @return BelongsTo<Deposito, $this> */
    public function deposito(): BelongsTo
    {
        return $this->belongsTo(Deposito::class);
    }

    /** ¿Puede ver (o editar, si $editar) la sección? */
    public function puede(string $seccion, bool $editar = false): bool
    {
        $nivel = $this->role?->nivel($seccion) ?? 'ninguno';

        return $editar ? $nivel === 'editar' : $nivel !== 'ninguno';
    }

    /**
     * Usuarios activos que pueden editar Usuarios y Roles: siempre tiene que quedar al menos uno.
     *
     * @return Builder<User>
     */
    public static function administradores(): Builder
    {
        return self::query()->where('activo', true)
            ->whereHas('role', fn ($q) => $q->where('permisos->usuarios', 'editar')->where('permisos->roles', 'editar'));
    }

    public function esChofer(): bool
    {
        return (bool) $this->role?->es_chofer;
    }
}
