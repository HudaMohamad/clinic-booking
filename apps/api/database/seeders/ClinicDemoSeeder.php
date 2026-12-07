<?php

namespace Database\Seeders;

use App\Services\ClinicStateService;
use Illuminate\Database\Seeder;

class ClinicDemoSeeder extends Seeder
{
    public function run(): void
    {
        app(ClinicStateService::class)->seedFromDemoFileIfEmpty();
    }
}