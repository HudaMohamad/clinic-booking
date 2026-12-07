<?php

namespace App\Services;

use App\Models\ClinicApplicationState;
use RuntimeException;

class ClinicStateService
{
    public function get(): array
    {
        $row = ClinicApplicationState::query()->first();
        if (! $row) {
            throw new RuntimeException('Clinic demo state is not seeded.');
        }

        return $row->data;
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function save(array $data): void
    {
        ClinicApplicationState::query()->updateOrCreate(
            ['id' => 1],
            ['data' => $data],
        );
    }

    public function seedFromDemoFileIfEmpty(): void
    {
        if (ClinicApplicationState::query()->exists()) {
            return;
        }

        $path = storage_path('app/demo/clinic-state.json');
        if (! is_file($path)) {
            throw new RuntimeException('Missing demo state file: '.$path);
        }

        $json = file_get_contents($path);
        $data = json_decode($json, true, flags: JSON_THROW_ON_ERROR);
        $this->save($data);
    }
}