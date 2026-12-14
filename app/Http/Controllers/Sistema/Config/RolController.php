<?php

namespace App\Http\Controllers\Sistema\Config;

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
        return Inertia::render('sistema/config/roles', [
            // Cada rol con sus permisos en este sistema (más Usuarios y Roles, que valen para todos).
            'roles' => Role::query()->visiblesEn($this->sistema())->withCount('users')->orderBy('id')->get()
                ->map(fn (Role $r) => [...$r->only(['id', 'nombre', 'es_chofer', 'users_count']), 'permisos' => $r->permisosEn($this->sistema())]),
            'secciones' => $this->sistema()->secciones(),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        // El rol nuevo es del sistema en el que se crea.
        Role::create($this->validar($request) + ['permisos' => Role::todo('ninguno'), 'sistema' => $this->sistema()]);
        $this->toast('Rol creado.');

        return back();
    }

    public function update(Request $request, Role $rol): RedirectResponse
    {
        $this->delSistemaActual($rol);
        $data = $this->validar($request, $rol);
        $this->sinPerderAdmin(fn () => $rol->update($data));

        return back();
    }

    public function destroy(Role $rol): RedirectResponse
    {
        $this->delSistemaActual($rol);

        if ($rol->users()->exists()) {
            $this->toast('El rol tiene usuarios: asignales otro rol antes de borrarlo.', 'error');
        } else {
            $rol->delete();
            $this->toast('Rol eliminado.');
        }

        return back();
    }

    /** Un rol de otro sistema no se toca desde acá. */
    private function delSistemaActual(Role $rol): void
    {
        abort_if($rol->sistema && $rol->sistema !== $this->sistema(), 404);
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
            // Se reemplazan los permisos de este sistema: los de los otros sistemas quedan como estaban.
            // Solo se guardan secciones conocidas; las que falten quedan sin acceso.
            $plano = [...Role::todoEn($this->sistema(), 'ninguno'), ...array_intersect_key($data['permisos'], $this->sistema()->secciones())];
            $data['permisos'] = $rol ? $rol->conPermisosEn($this->sistema(), $plano) : Role::plano($this->sistema(), $plano);
        }

        return $data;
    }
}
