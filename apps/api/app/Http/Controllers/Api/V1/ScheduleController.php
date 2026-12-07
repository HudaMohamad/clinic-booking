<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\V1\Concerns\ResolvesApiUser;
use App\Http\Controllers\Controller;
use App\Services\ClinicDomainService;
use App\Services\ClinicExtendedService;
use App\Services\ClinicMutationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ScheduleController extends Controller
{
    use ResolvesApiUser;

    public function overview(Request $request, ClinicExtendedService $extended): JsonResponse
    {
        return response()->json(['data' => $extended->scheduleOverview($this->apiUser($request))]);
    }

    public function show(Request $request, string $dentistId, ClinicDomainService $domain): JsonResponse
    {
        return response()->json(['data' => $domain->getDentistSchedule($this->apiUser($request), $dentistId)]);
    }

    public function update(Request $request, string $dentistId, ClinicMutationService $mutations): JsonResponse
    {
        $validated = $request->validate([
            'rows' => ['required', 'array'],
            'expectedVersion' => ['required', 'integer'],
            'fromDate' => ['required', 'string'],
        ]);
        $result = $mutations->saveDentistSchedule(
            $this->apiUser($request),
            $dentistId,
            $validated['rows'],
            $validated['expectedVersion'],
            $validated['fromDate'],
        );

        return response()->json(['data' => $result]);
    }

    public function storeException(Request $request, ClinicMutationService $mutations): JsonResponse
    {
        $validated = $request->validate([
            'dentistId' => ['required', 'string'],
            'kind' => ['required', 'string'],
            'startsAt' => ['required', 'string'],
            'endsAt' => ['required', 'string'],
            'allDay' => ['required', 'boolean'],
            'reason' => ['required', 'string'],
        ]);
        $result = $mutations->addScheduleException($this->apiUser($request), $validated);

        return response()->json(['data' => $result], 201);
    }

    public function destroyException(Request $request, string $id, ClinicMutationService $mutations): JsonResponse
    {
        $mutations->deleteScheduleException($this->apiUser($request), $id);

        return response()->json(['ok' => true]);
    }

    public function flagAppointments(Request $request, ClinicExtendedService $extended): JsonResponse
    {
        $validated = $request->validate(['ids' => ['required', 'array'], 'ids.*' => ['string']]);
        $extended->flagAppointmentsReschedule($this->apiUser($request), $validated['ids']);

        return response()->json(['ok' => true]);
    }

    public function storeAssistant(Request $request, ClinicExtendedService $extended): JsonResponse
    {
        $validated = $request->validate([
            'dentistId' => ['required', 'string'],
            'assistantStaffId' => ['required', 'string'],
            'validFrom' => ['required', 'string'],
            'validTo' => ['nullable', 'string'],
        ]);
        $row = $extended->addAssistant($this->apiUser($request), $validated);

        return response()->json(['data' => $row], 201);
    }

    public function saveDentistServices(Request $request, string $dentistId, ClinicExtendedService $extended): JsonResponse
    {
        $validated = $request->validate(['serviceIds' => ['required', 'array'], 'serviceIds.*' => ['string']]);
        $extended->saveDentistServices($this->apiUser($request), $dentistId, $validated['serviceIds']);

        return response()->json(['ok' => true]);
    }
}