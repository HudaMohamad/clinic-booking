<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\V1\Concerns\ResolvesApiUser;
use App\Http\Controllers\Controller;
use App\Services\ClinicDomainService;
use App\Services\ClinicMutationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class QueueController extends Controller
{
    use ResolvesApiUser;

    public function waiting(Request $request, ClinicDomainService $domain): JsonResponse
    {
        return response()->json(['data' => $domain->listWaiting($this->apiUser($request))]);
    }

    public function storeWaiting(Request $request, ClinicMutationService $mutations): JsonResponse
    {
        $validated = $request->validate([
            'patientId' => ['required', 'string'],
            'serviceId' => ['required', 'string'],
            'dentistId' => ['nullable', 'string'],
            'dateFrom' => ['required', 'string'],
            'dateTo' => ['required', 'string'],
            'timeFrom' => ['required', 'string'],
            'timeTo' => ['required', 'string'],
        ]);
        $row = $mutations->addWaiting($this->apiUser($request), $validated);

        return response()->json(['data' => $row], 201);
    }

    public function cancelWaiting(Request $request, string $id, ClinicMutationService $mutations): JsonResponse
    {
        $mutations->cancelWaiting($this->apiUser($request), $id);

        return response()->json(['ok' => true]);
    }

    public function claims(Request $request, ClinicDomainService $domain): JsonResponse
    {
        return response()->json(['data' => $domain->listClaims($this->apiUser($request))]);
    }

    public function guardians(Request $request, ClinicDomainService $domain): JsonResponse
    {
        return response()->json(['data' => $domain->listGuardians($this->apiUser($request))]);
    }
}