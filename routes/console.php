<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Respaldo diario de la base. En el servidor tiene que correr `php artisan schedule:run` cada minuto (cron).
Schedule::command('takmago:respaldar')->dailyAt('03:00')->onOneServer()->withoutOverlapping();
