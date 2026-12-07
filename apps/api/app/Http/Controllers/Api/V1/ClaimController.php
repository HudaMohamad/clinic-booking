<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\V1\Concerns\ResolvesApiUser;
use App\Http\Controllers\Controller;
use App\Services\ClinicMutationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ClaimController extends Controller
{
    use ResolvesApiUser;

    public function decide(Request $request, string $id, ClinicMutationService $mutations): JsonResponse
    {
        $validated = $request->validate([
            'approve' => ['required', 'boolean'],
            'note' => ['required', 'string'],
        ]);
        $mutations->decideClaim($this->apiUser($request), $id, $validated['approve'], $validated['note']);

        return response()->json(['ok' => true]);
    }
}