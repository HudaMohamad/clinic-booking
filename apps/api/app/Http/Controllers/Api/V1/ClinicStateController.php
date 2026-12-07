<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Services\ClinicStateService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ClinicStateController extends Controller
{
    public function show(ClinicStateService $state): JsonResponse
    {
        return response()->json(['data' => $state->get()]);
    }

    public function update(Request $request, ClinicStateService $state): JsonResponse
    {
        $validated = $request->validate([
            'data' => ['required', 'array'],
        ]);

        $state->save($validated['data']);

        return response()->json(['ok' => true]);
    }
}