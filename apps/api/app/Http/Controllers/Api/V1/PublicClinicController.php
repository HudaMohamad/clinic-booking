<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Services\ClinicStateService;
use Illuminate\Http\JsonResponse;

class PublicClinicController extends Controller
{
    public function bootstrap(ClinicStateService $state): JsonResponse
    {
        $db = $state->get();
        $settings = $db['settings'] ?? [];

        return response()->json([
            'clinic' => [
                'nameAr' => $settings['clinicNameAr'] ?? '',
                'nameEn' => $settings['clinicNameEn'] ?? '',
                'phone' => $settings['phone'] ?? '',
                'email' => $settings['email'] ?? '',
                'address' => $settings['address'] ?? '',
                'logoDataUrl' => $settings['logoDataUrl'] ?? null,
                'welcomeAr' => $settings['welcomeAr'] ?? '',
                'welcomeEn' => $settings['welcomeEn'] ?? '',
                'timeZone' => $settings['timeZone'] ?? 'Asia/Damascus',
                'decimals' => $settings['decimals'] ?? 0,
            ],
        ]);
    }

    public function services(ClinicStateService $state): JsonResponse
    {
        $db = $state->get();
        $categories = collect($db['categories'] ?? [])->keyBy('id');
        $items = collect($db['services'] ?? [])
            ->filter(fn (array $item) => ! empty($item['active']) && ! empty($item['online']))
            ->map(fn (array $item) => [
                ...$item,
                'category' => $categories->get($item['categoryId'] ?? ''),
            ])
            ->values()
            ->all();

        return response()->json(['data' => $items]);
    }

    public function dentists(ClinicStateService $state): JsonResponse
    {
        $db = $state->get();
        $specializations = collect($db['specializations'] ?? [])->keyBy('id');
        $items = collect($db['staff'] ?? [])
            ->filter(fn (array $item) => ! empty($item['isDentist'])
                && ($item['status'] ?? '') === 'active'
                && ! empty($item['acceptsOnline']))
            ->map(fn (array $item) => [
                'id' => $item['id'],
                'fullName' => $item['fullName'],
                'altName' => $item['altName'] ?? null,
                'photoUrl' => '/dentists/'.$item['id'].'.jpg',
                'specializations' => collect($item['specializationIds'] ?? [])
                    ->map(fn (string $id) => $specializations->get($id))
                    ->filter()
                    ->values()
                    ->all(),
            ])
            ->values()
            ->all();

        return response()->json(['data' => $items]);
    }
}