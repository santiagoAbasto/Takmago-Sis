<?php

namespace App\Http\Controllers\Sistema\Config;

use App\Enums\Sistema;
use App\Http\Controllers\Controller;
use App\Models\Role;
use App\Models\User;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;
use Inertia\Inertia;
use Inertia\Response;

class UsuarioController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('sistema/config/usuarios', [
            // Cada sistema muestra su gente: usuarios con un rol de este sistema o de todos (o sin rol).
            'usuarios' => User::query()->where(fn ($q) => $q->whereNull('role_id')->orWhereHas('role', fn ($r) => $r->visiblesEn($this->sistema())))
                ->with(['role:id,nombre', 'deposito:id,nombre'])->orderByDesc('activo')->orderBy('name')
                ->get(['id', 'name', 'email', 'role_id', 'deposito_id', 'turno', 'activo', 'ultimo_acceso_at']),
            'roles' => Role::query()->visiblesEn($this->sistema())->orderBy('id')->get(['id', 'nombre']),
            'depositos' => $this->sistema()->multiDeposito() ? $this->depositos() : [],
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        User::create($this->validar($request) + ['email_verified_at' => now()]);
        $this->toast('Usuario creado.');

        return back();
    }

    public function update(Request $request, User $usuario): RedirectResponse
    {
        $data = $this->validar($request, $usuario);

        // Nadie se saca acceso a sí mismo por error: la baja o el cambio de rol propio los hace otro administrador.
        if ($usuario->is($request->user()) && (! ($data['activo'] ?? true) || (int) $data['role_id'] !== $usuario->role_id)) {
            $this->toast('No podés darte de baja ni cambiarte el rol a vos mismo: pedíselo a otro administrador.', 'error');

            return back();
        }

        if ($this->sinPerderAdmin(fn () => $usuario->update(array_filter($data, fn ($v, $k) => $k !== 'password' || filled($v), ARRAY_FILTER_USE_BOTH)))) {
            $this->toast('Usuario actualizado.');
        }

        return back();
    }

    public function destroy(Request $request, User $usuario): RedirectResponse
    {
        if ($usuario->is($request->user())) {
            $this->toast('No podés borrar tu propio usuario.', 'error');

            return back();
        }

        $this->sinPerderAdmin(fn () => $this->borrarODarDeBaja($usuario, 'Usuario'));

        return back();
    }

    /** @return array<string, mixed> */
    private function validar(Request $request, ?User $usuario = null): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', Rule::unique('users')->ignore($usuario)],
            'password' => [$usuario ? 'nullable' : 'required', Password::defaults()],
            'role_id' => ['required', Rule::exists('roles', 'id')->where(fn ($q) => $q->whereNull('sistema')->orWhere('sistema', $this->sistema()->value))],
            // El depósito de un usuario es de Avícola; con un solo depósito no se pide ni se toca.
            'deposito_id' => $this->sistema()->multiDeposito() ? ['nullable', $this->activo('depositos', $usuario?->deposito_id)] : ['exclude'],
            'turno' => ['nullable', Rule::in(array_keys(Sistema::todosLosTurnos()))],
            'activo' => ['boolean'],
        ]);
    }
}
