<?php

namespace App\Console\Commands;

use App\Models\ClinicApplicationState;
use App\Services\ClinicStateService;
use Illuminate\Console\Command;

class ImportClinicDemoCommand extends Command
{
    protected $signature = 'clinic:import-demo {--force : Replace existing demo state}';

    protected $description = 'Import clinic demo JSON into the database (from storage/app/demo/clinic-state.json)';

    public function handle(ClinicStateService $state): int
    {
        if (ClinicApplicationState::query()->exists() && ! $this->option('force')) {
            $this->error('Clinic state already exists. Use --force to replace.');

            return self::FAILURE;
        }

        ClinicApplicationState::query()->delete();
        $state->seedFromDemoFileIfEmpty();
        $this->info('Clinic demo state imported.');

        return self::SUCCESS;
    }
}