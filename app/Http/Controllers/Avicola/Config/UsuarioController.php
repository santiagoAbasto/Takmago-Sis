<?php

namespace App\Http\Controllers\Avicola\Config;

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
        return Inertia::render('avicola/config/usuarios', [
            'usuarios' => User::query()->with(['role:id,nombre', 'deposito:id,nombre'])->orderByDesc('activo')->orderBy('name')
                ->get(['id', 'name', 'email', 'role_id', 'deposito_id', 'turno', 'activo', 'ultimo_acceso_at']),
            'roles' => Role::query()->orderBy('id')->get(['id', 'nombre']),
            'depositos' => $this->depositos(),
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
        abort_if($usuario->is($request->user()) && ! $data['activo'], 422, 'No podés darte de baja a vos mismo.');
        $usuario->update(array_filter($data, fn ($v, $k) => $k !== 'password' || filled($v), ARRAY_FILTER_USE_BOTH));
        $this->toast('Usuario actualizado.');

        return back();
    }

    public function destroy(Request $request, User $usuario): RedirectResponse
    {
        abort_if($usuario->is($request->user()), 422, 'No podés borrar tu propio usuario.');
        $this->borrarODarDeBaja($usuario, 'Usuario');

        return back();
    }

    /** @return array<string, mixed> */
    private function validar(Request $request, ?User $usuario = null): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', Rule::unique('users')->ignore($usuario)],
            'password' => [$usuario ? 'nullable' : 'required', Password::defaults()],
            'role_id' => ['required', Rule::exists('roles', 'id')],
            'deposito_id' => ['nullable', Rule::exists('depositos', 'id')],
            'turno' => ['nullable', 'in:manana,tarde'],
            'activo' => ['boolean'],
        ]);
    }
}
