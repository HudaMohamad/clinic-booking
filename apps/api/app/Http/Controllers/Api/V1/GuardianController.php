<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\V1\Concerns\ResolvesApiUser;
use App\Http\Controllers\Controller;
use App\Services\ClinicMutationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class GuardianController extends Controller
{
    use ResolvesApiUser;

    public function store(Request $request, ClinicMutationService $mutations): JsonResponse
    {
        $validated = $request->validate([
            'patientId' => ['required', 'string'],
            'userId' => ['nullable', 'string'],
            'fullName' => ['nullable', 'string'],
            'phone' => ['nullable', 'string'],
            'email' => ['nullable', 'string'],
            'relationship' => ['required', 'string'],
            'documentsSeen' => ['array'],
            'verified' => ['boolean'],
        ]);
        $link = $mutations->addGuardian($this->apiUser($request), $validated);

        return response()->json(['data' => $link], 201);
    }

    public function verify(Request $request, string $id, ClinicMutationService $mutations): JsonResponse
    {
        $validated = $request->validate([
            'documentsSeen' => ['required', 'array', 'min:1'],
            'notes' => ['nullable', 'string'],
        ]);
        $expires = $mutations->verifyGuardian($this->apiUser($request), $id, $validated['documentsSeen'], $validated['notes'] ?? '');

        return response()->json(['expiresOn' => $expires]);
    }

    public function act(Request $request, string $id, ClinicMutationService $mutations): JsonResponse
    {
        $validated = $request->validate([
            'action' => ['required', 'in:reject,restrict,unrestrict,revoke'],
            'reason' => ['required', 'string'],
        ]);
        $mutations->actGuardian($this->apiUser($request), $id, $validated['action'], $validated['reason']);

        return response()->json(['ok' => true]);
    }
}