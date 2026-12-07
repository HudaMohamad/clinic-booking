<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\V1\Concerns\ResolvesApiUser;
use App\Http\Controllers\Controller;
use App\Services\ClinicMutationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class HoldController extends Controller
{
    use ResolvesApiUser;

    public function store(Request $request, ClinicMutationService $mutations): JsonResponse
    {
        $validated = $request->validate([
            'dentistId' => ['required', 'string'],
            'startsAt' => ['required', 'string'],
            'endsAt' => ['required', 'string'],
        ]);
        $hold = $mutations->createHold($this->apiUser($request), $validated);

        return response()->json(['data' => $hold], 201);
    }
}