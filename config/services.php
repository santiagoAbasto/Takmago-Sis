<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Resend, Postmark, AWS, and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    // Motor de ruteo para la hoja de ruta (API de OSRM). El servidor público de demostración sirve para probar;
    // en producción conviene uno propio o contratado. Vacío: el recorrido se estima en línea recta.
    'ruteo' => [
        'url' => env('RUTEO_URL', 'https://router.project-osrm.org'),
        'perfil' => env('RUTEO_PERFIL', 'driving'),
        'timeout' => (int) env('RUTEO_TIMEOUT', 8),
    ],

];
