<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\V1\Concerns\ResolvesApiUser;
use App\Http\Controllers\Controller;
use App\Services\ClinicDomainService;
use App\Services\ClinicExtendedService;
use App\Services\ClinicMutationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class StaffController extends Controller
{
    use ResolvesApiUser;

    public function index(Request $request, ClinicDomainService $domain): JsonResponse
    {
        return response()->json(['data' => $domain->listStaff($this->apiUser($request))]);
    }

    public function store(Request $request, ClinicMutationService $mutations): JsonResponse
    {
        $validated = $request->validate([
            'fullName' => ['required', 'string'],
            'altName' => ['nullable', 'string'],
            'jobTitle' => ['nullable', 'string'],
            'phone' => ['nullable', 'string'],
            'hireDate' => ['nullable', 'string'],
            'isDentist' => ['boolean'],
            'userId' => ['nullable', 'string'],
            'licenseNumber' => ['nullable', 'string'],
            'specializationIds' => ['nullable', 'array'],
            'acceptsOnline' => ['boolean'],
        ]);
        $row = $mutations->saveStaff($this->apiUser($request), $validated);

        return response()->json(['data' => $row], 201);
    }

    public function update(Request $request, string $id, ClinicMutationService $mutations): JsonResponse
    {
        $validated = $request->validate([
            'fullName' => ['sometimes', 'string'],
            'altName' => ['nullable', 'string'],
            'jobTitle' => ['nullable', 'string'],
            'phone' => ['nullable', 'string'],
            'hireDate' => ['nullable', 'string'],
            'isDentist' => ['boolean'],
            'userId' => ['nullable', 'string'],
            'licenseNumber' => ['nullable', 'string'],
            'specializationIds' => ['nullable', 'array'],
            'acceptsOnline' => ['boolean'],
            'expectedVersion' => ['sometimes', 'integer'],
        ]);
        $validated['id'] = $id;
        $row = $mutations->saveStaff($this->apiUser($request), $validated);

        return response()->json(['data' => $row]);
    }

    public function toggleStatus(Request $request, string $id, ClinicMutationService $mutations): JsonResponse
    {
        $validated = $request->validate(['reason' => ['required', 'string']]);
        $affected = $mutations->toggleStaffStatus($this->apiUser($request), $id, $validated['reason']);

        return response()->json(['data' => $affected]);
    }

    public function storeSpecialization(Request $request, ClinicExtendedService $extended): JsonResponse
    {
        $validated = $request->validate([
            'nameAr' => ['required', 'string'],
            'nameEn' => ['required', 'string'],
        ]);
        $row = $extended->addSpecialization($this->apiUser($request), $validated['nameAr'], $validated['nameEn']);

        return response()->json(['data' => $row], 201);
    }
}