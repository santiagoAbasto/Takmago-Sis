<?php

namespace Tests\Feature;

use App\Enums\Sistema;
use App\Models\Deposito;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Los roles de Avícola y de Recyclamen no se mezclan; el Administrador es de los dos. */
class RolesPorSistemaTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): User
    {
        return User::factory()->create(['role_id' => Role::create(['nombre' => 'Administrador', 'permisos' => Role::todo('editar')])->id]);
    }

    private function rol(Sistema $sistema, array $permisos = ['pedidos' => 'editar']): Role
    {
        return Role::create(['nombre' => 'Vendedor '.$sistema->value, 'sistema' => $sistema, 'permisos' => Role::plano($sistema, $permisos)]);
    }

    public function test_cada_sistema_ve_y_asigna_solo_sus_roles(): void
    {
        $admin = $this->admin();
        $avicola = $this->rol(Sistema::Avicola);
        $recyclamen = $this->rol(Sistema::Recyclamen);

        $this->actingAs($admin)->get(route('sistema.config.roles.index', ['sistema' => 'recyclamen']))
            ->assertInertia(fn ($page) => $page->where('roles', fn ($r) => collect($r)->pluck('id')->all() === [$admin->role_id, $recyclamen->id])->etc());
        $this->actingAs($admin)->get(route('sistema.config.usuarios.index', ['sistema' => 'recyclamen']))
            ->assertInertia(fn ($page) => $page->where('roles', fn ($r) => collect($r)->pluck('id')->all() === [$admin->role_id, $recyclamen->id])->etc());

        $this->actingAs($admin)->post(route('sistema.config.usuarios.store', ['sistema' => 'recyclamen']), [
            'name' => 'Ana', 'email' => 'ana@example.com', 'password' => 'Clave-de-prueba-1', 'role_id' => $avicola->id,
        ])->assertSessionHasErrors('role_id');
        $this->actingAs($admin)->put(route('sistema.config.roles.update', ['sistema' => 'recyclamen', 'rol' => $avicola->id]), ['nombre' => 'X'])->assertNotFound();
    }

    public function test_el_rol_nuevo_es_del_sistema_donde_se_crea(): void
    {
        $this->actingAs($this->admin())->post(route('sistema.config.roles.store', ['sistema' => 'recyclamen']), ['nombre' => 'Operario Recyclamen'])
            ->assertSessionHasNoErrors();

        $this->assertSame(Sistema::Recyclamen, Role::where('nombre', 'Operario Recyclamen')->firstOrFail()->sistema);
    }

    public function test_un_rol_de_un_sistema_no_entra_al_otro_y_va_directo_al_suyo(): void
    {
        $user = User::factory()->create(['role_id' => $this->rol(Sistema::Recyclamen, ['pedidos' => 'editar', 'usuarios' => 'ver'])->id]);

        $this->assertFalse($user->accedeA(Sistema::Avicola), 'ni por Usuarios, que es global');
        $this->actingAs($user)->get(route('sistema.config.usuarios.index', ['sistema' => 'avicola']))->assertForbidden();
        $this->actingAs($user)->get(route('sistemas'))->assertRedirect(route('sistema.inicio', ['sistema' => 'recyclamen']));
        $this->actingAs($this->admin())->get(route('sistemas'))->assertOk();
    }

    public function test_la_migracion_parte_los_roles_que_servian_en_los_dos_sistemas(): void
    {
        $migracion = require database_path('migrations/2026_12_11_100000_roles_por_sistema.php');
        $migracion->down();
        $ambos = fn (array $plano) => Role::plano(Sistema::Recyclamen, $plano, Role::plano(Sistema::Avicola, $plano));
        $insertar = fn (string $nombre, array $permisos) => DB::table('roles')->insertGetId(['nombre' => $nombre, 'permisos' => json_encode($permisos), 'es_chofer' => false]);
        $admin = $insertar('Administrador', Role::todo('editar'));
        $vendedor = $insertar('Vendedor', $ambos(['pedidos' => 'editar']));
        $chofer = $insertar('Chofer', Role::plano(Sistema::Avicola, ['hoja_ruta' => 'editar']));
        $depRecyclamen = Sistema::Recyclamen->usar(fn () => Deposito::create(['nombre' => 'Depósito Recyclamen', 'tipo' => 'productivo'])->id);
        $deAvicola = User::factory()->create(['role_id' => $vendedor]);
        $deRecyclamen = User::factory()->create(['role_id' => $vendedor, 'deposito_id' => $depRecyclamen]);

        $migracion->up();

        $copia = Role::where('nombre', 'Vendedor Recyclamen')->firstOrFail();
        $this->assertNull(Role::find($admin)->sistema);
        $this->assertSame(Sistema::Avicola, Role::find($chofer)->sistema);
        $this->assertSame(Sistema::Avicola, Role::find($vendedor)->sistema);
        $this->assertSame('ninguno', Role::find($vendedor)->nivel('pedidos', Sistema::Recyclamen));
        $this->assertSame('editar', $copia->nivel('pedidos', Sistema::Recyclamen));
        $this->assertSame($vendedor, $deAvicola->fresh()->role_id);
        $this->assertSame($copia->id, $deRecyclamen->fresh()->role_id);
    }
}
