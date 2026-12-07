<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\V1\Concerns\ResolvesApiUser;
use App\Http\Controllers\Controller;
use App\Services\ClinicDomainService;
use App\Services\ClinicMutationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ClinicSettingsController extends Controller
{
    use ResolvesApiUser;

    public function show(Request $request, ClinicDomainService $domain): JsonResponse
    {
        return response()->json(['data' => $domain->settings($this->apiUser($request))]);
    }

    public function update(Request $request, ClinicMutationService $mutations): JsonResponse
    {
        $validated = $request->validate([
            'expectedVersion' => ['required', 'integer'],
            'patch' => ['required', 'array'],
        ]);
        $settings = $mutations->saveSettings($this->apiUser($request), $validated['patch'], $validated['expectedVersion']);

        return response()->json(['data' => $settings]);
    }
}