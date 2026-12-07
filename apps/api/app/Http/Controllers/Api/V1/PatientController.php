<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\V1\Concerns\ResolvesApiUser;
use App\Http\Controllers\Controller;
use App\Services\ClinicDomainService;
use App\Services\ClinicMutationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PatientController extends Controller
{
    use ResolvesApiUser;

    public function index(Request $request, ClinicDomainService $domain): JsonResponse
    {
        $user = $this->apiUser($request);
        $data = $domain->listPatients($user, $request->only(['q', 'status', 'minors']));

        return response()->json(['data' => $data]);
    }

    public function show(Request $request, string $id, ClinicDomainService $domain): JsonResponse
    {
        return response()->json(['data' => $domain->getPatient($this->apiUser($request), $id)]);
    }

    public function store(Request $request, ClinicMutationService $mutations): JsonResponse
    {
        $validated = $request->validate([
            'fullName' => ['required', 'string'],
            'phone' => ['required', 'string'],
            'dateOfBirth' => ['required', 'string'],
            'gender' => ['required', 'string'],
            'altName' => ['nullable', 'string'],
            'email' => ['nullable', 'string'],
            'address' => ['nullable', 'string'],
            'emergencyName' => ['nullable', 'string'],
            'emergencyPhone' => ['nullable', 'string'],
            'emergencyRelationship' => ['nullable', 'string'],
            'guardian' => ['nullable', 'array'],
        ]);
        $patient = $mutations->savePatient($this->apiUser($request), $validated);

        return response()->json(['data' => $patient], 201);
    }

    public function update(Request $request, string $id, ClinicMutationService $mutations): JsonResponse
    {
        $validated = $request->validate([
            'fullName' => ['sometimes', 'string'],
            'phone' => ['sometimes', 'string'],
            'dateOfBirth' => ['sometimes', 'string'],
            'gender' => ['sometimes', 'string'],
            'altName' => ['nullable', 'string'],
            'email' => ['nullable', 'string'],
            'address' => ['nullable', 'string'],
            'emergencyName' => ['nullable', 'string'],
            'emergencyPhone' => ['nullable', 'string'],
            'emergencyRelationship' => ['nullable', 'string'],
            'expectedVersion' => ['sometimes', 'integer'],
        ]);
        $validated['id'] = $id;
        $patient = $mutations->savePatient($this->apiUser($request), $validated);

        return response()->json(['data' => $patient]);
    }

    public function archive(Request $request, string $id, ClinicMutationService $mutations): JsonResponse
    {
        $validated = $request->validate([
            'reason' => ['required', 'string'],
            'restore' => ['sometimes', 'boolean'],
        ]);
        $mutations->archivePatient($this->apiUser($request), $id, $validated['reason'], (bool) ($validated['restore'] ?? false));

        return response()->json(['ok' => true]);
    }

    public function resetNoShow(Request $request, string $id, ClinicMutationService $mutations): JsonResponse
    {
        $validated = $request->validate(['reason' => ['required', 'string']]);
        $mutations->resetPatientNoShow($this->apiUser($request), $id, $validated['reason']);

        return response()->json(['ok' => true]);
    }
}