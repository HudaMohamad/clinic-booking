<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\V1\Concerns\ResolvesApiUser;
use App\Http\Controllers\Controller;
use App\Services\ClinicExtendedService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class UserController extends Controller
{
    use ResolvesApiUser;

    public function index(Request $request, ClinicExtendedService $extended): JsonResponse
    {
        return response()->json(['data' => $extended->listStaffUsers($this->apiUser($request))]);
    }

    public function invite(Request $request, ClinicExtendedService $extended): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string'],
            'fullName' => ['required', 'string'],
            'role' => ['required', 'string'],
            'phone' => ['required', 'string'],
            'language' => ['required', 'in:ar,en'],
        ]);
        $data = $extended->inviteUser($this->apiUser($request), $validated);

        return response()->json(['data' => $data], 201);
    }

    public function update(Request $request, string $id, ClinicExtendedService $extended): JsonResponse
    {
        $validated = $request->validate([
            'role' => ['sometimes', 'string'],
            'phone' => ['sometimes', 'string'],
            'language' => ['sometimes', 'in:ar,en'],
            'expectedVersion' => ['required', 'integer'],
        ]);
        $data = $extended->updateUser($this->apiUser($request), $id, $validated);

        return response()->json(['data' => $data]);
    }

    public function setStatus(Request $request, string $id, ClinicExtendedService $extended): JsonResponse
    {
        $validated = $request->validate([
            'active' => ['required', 'boolean'],
            'reason' => ['required', 'string'],
        ]);
        $extended->setUserStatus($this->apiUser($request), $id, $validated['active'], $validated['reason']);

        return response()->json(['ok' => true]);
    }

    public function sendReset(Request $request, string $id, ClinicExtendedService $extended): JsonResponse
    {
        $extended->sendUserReset($this->apiUser($request), $id);

        return response()->json(['ok' => true]);
    }

    public function setManager(Request $request, string $id, ClinicExtendedService $extended): JsonResponse
    {
        $validated = $request->validate(['enabled' => ['required', 'boolean']]);
        $extended->setManager($this->apiUser($request), $id, $validated['enabled']);

        return response()->json(['ok' => true]);
    }
}