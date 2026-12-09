<?php

namespace App\Http\Controllers\Avicola\Config;

use App\Http\Controllers\Controller;
use App\Models\Role;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class RolController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('avicola/config/roles', [
            'roles' => Role::query()->withCount('users')->orderBy('id')->get(),
            'secciones' => Role::SECCIONES,
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        Role::create($this->validar($request) + ['permisos' => Role::todo('ninguno')]);
        $this->toast('Rol creado.');

        return back();
    }

    public function update(Request $request, Role $rol): RedirectResponse
    {
        $data = $this->validar($request, $rol);
        $this->sinPerderAdmin(fn () => $rol->update($data));

        return back();
    }

    public function destroy(Role $rol): RedirectResponse
    {
        if ($rol->users()->exists()) {
            $this->toast('El rol tiene usuarios: asignales otro rol antes de borrarlo.', 'error');
        } else {
            $rol->delete();
            $this->toast('Rol eliminado.');
        }

        return back();
    }

    /** @return array<string, mixed> */
    private function validar(Request $request, ?Role $rol = null): array
    {
        $data = $request->validate([
            'nombre' => [$rol ? 'sometimes' : 'required', 'string', 'max:60', Rule::unique('roles')->ignore($rol)],
            'es_chofer' => ['sometimes', 'boolean'],
            'permisos' => ['sometimes', 'array'],
            'permisos.*' => [Rule::in(Role::NIVELES)],
        ]);

        if (isset($data['permisos'])) {
            // Solo se guardan secciones conocidas; las que falten quedan sin acceso.
            $data['permisos'] = array_merge(Role::todo('ninguno'), array_intersect_key($data['permisos'], Role::SECCIONES));
        }

        return $data;
    }
}
