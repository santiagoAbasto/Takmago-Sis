<?php

namespace App\Console\Commands;

use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;

/**
 * Respaldo diario de la base del sistema, y solo de esa base: mysqldump en una transacción
 * (no frena a los usuarios), comprimido, y se conservan los últimos N días.
 */
#[Signature('takmago:respaldar {--dir= : Carpeta destino (por defecto storage/app/private/respaldos)} {--dias=30 : Días de respaldos que se conservan}')]
#[Description('Respalda la base de datos del sistema con mysqldump (comprimido y con rotación)')]
class RespaldarBase extends Command
{
    public function handle(): int
    {
        $config = config('database.connections.'.config('database.default'));

        if (! in_array($config['driver'] ?? null, ['mysql', 'mariadb'], true)) {
            $this->error('El respaldo es para MySQL o MariaDB: la conexión actual es '.($config['driver'] ?? 'desconocida').'.');

            return self::FAILURE;
        }

        $dir = $this->option('dir') ?: storage_path('app/private/respaldos');
        File::ensureDirectoryExists($dir, 0700);
        $base = $config['database'];
        $sql = $dir.'/'.$base.'-'.now()->format('Y-m-d-His').'.sql';

        // La contraseña va en un archivo temporal privado: en la línea de comandos la vería cualquiera con `ps`.
        $credenciales = tempnam(sys_get_temp_dir(), 'respaldo');
        chmod($credenciales, 0600);
        file_put_contents($credenciales, "[client]\nuser=\"{$config['username']}\"\npassword=\"{$config['password']}\"\nhost=\"{$config['host']}\"\nport=\"{$config['port']}\"\n");

        try {
            $resultado = Process::timeout(3600)->run([
                'mysqldump', '--defaults-extra-file='.$credenciales,
                '--single-transaction', '--quick', '--routines', '--triggers', '--no-tablespaces',
                '--result-file='.$sql, $base,
            ]);
        } finally {
            unlink($credenciales);
        }

        if ($resultado->failed()) {
            File::delete($sql);
            $this->error('mysqldump falló: '.trim($resultado->errorOutput()));

            return self::FAILURE;
        }

        copy($sql, 'compress.zlib://'.$sql.'.gz');
        unlink($sql);
        chmod($sql.'.gz', 0600);

        $viejos = collect(File::glob($dir.'/'.$base.'-*.sql.gz'))
            ->filter(fn (string $archivo) => File::lastModified($archivo) < now()->subDays((int) $this->option('dias'))->getTimestamp());
        File::delete($viejos->all());

        $this->info('Respaldo listo: '.$sql.'.gz ('.round(File::size($sql.'.gz') / 1024).' KB). Borrados por antigüedad: '.$viejos->count().'.');

        return self::SUCCESS;
    }
}
