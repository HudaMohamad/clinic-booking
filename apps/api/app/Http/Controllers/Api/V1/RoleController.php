<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\V1\Concerns\ResolvesApiUser;
use App\Http\Controllers\Controller;
use App\Services\ClinicExtendedService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class RoleController extends Controller
{
    use ResolvesApiUser;

    public function matrix(Request $request, ClinicExtendedService $extended): JsonResponse
    {
        return response()->json(['data' => $extended->roleMatrix($this->apiUser($request))]);
    }

    public function updateGroup(Request $request, ClinicExtendedService $extended): JsonResponse
    {
        $validated = $request->validate([
            'role' => ['required', 'string'],
            'codes' => ['required', 'array'],
            'codes.*' => ['string'],
            'enabled' => ['required', 'boolean'],
        ]);
        $data = $extended->setRoleGroup(
            $this->apiUser($request),
            $validated['role'],
            $validated['codes'],
            $validated['enabled'],
        );

        return response()->json(['data' => $data]);
    }
}