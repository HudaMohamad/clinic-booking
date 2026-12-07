<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\V1\Concerns\ResolvesApiUser;
use App\Http\Controllers\Controller;
use App\Services\ClinicDomainService;
use App\Services\ClinicMutationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AppointmentController extends Controller
{
    use ResolvesApiUser;

    public function index(Request $request, ClinicDomainService $domain): JsonResponse
    {
        $filters = $request->only(['from', 'to', 'serviceId', 'includeCancelled']);
        if ($request->filled('statuses')) {
            $filters['statuses'] = explode(',', (string) $request->query('statuses'));
        }
        if ($request->filled('dentistIds')) {
            $filters['dentistIds'] = explode(',', (string) $request->query('dentistIds'));
        }

        return response()->json(['data' => $domain->listAppointments($this->apiUser($request), $filters)]);
    }

    public function show(Request $request, string $id, ClinicDomainService $domain): JsonResponse
    {
        return response()->json(['data' => $domain->getAppointment($this->apiUser($request), $id)]);
    }

    public function store(Request $request, ClinicMutationService $mutations): JsonResponse
    {
        $validated = $request->validate([
            'idempotencyKey' => ['required', 'string'],
            'patientId' => ['required', 'string'],
            'dentistId' => ['required', 'string'],
            'startsAt' => ['required', 'string'],
            'endsAt' => ['required', 'string'],
            'serviceIds' => ['required', 'array', 'min:1'],
            'serviceIds.*' => ['string'],
            'notes' => ['nullable', 'string'],
            'channel' => ['required', 'string'],
            'override' => ['nullable', 'array'],
            'override.rule' => ['required_with:override', 'string'],
            'override.reason' => ['required_with:override', 'string'],
            'occurrences' => ['nullable', 'array'],
            'portal' => ['sometimes', 'boolean'],
        ]);

        $portal = (bool) ($validated['portal'] ?? false);
        unset($validated['portal']);
        $result = $mutations->bookAppointment($this->apiUser($request), $validated, $portal);

        return response()->json($result, 201);
    }

    public function reschedule(Request $request, string $id, ClinicMutationService $mutations): JsonResponse
    {
        $validated = $request->validate([
            'dentistId' => ['required', 'string'],
            'startsAt' => ['required', 'string'],
            'endsAt' => ['required', 'string'],
            'serviceIds' => ['required', 'array', 'min:1'],
            'serviceIds.*' => ['string'],
            'override' => ['nullable', 'array'],
        ]);
        $data = $mutations->rescheduleAppointment($this->apiUser($request), $id, $validated);

        return response()->json(['data' => $data]);
    }

    public function updateStatus(Request $request, string $id, ClinicDomainService $domain): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['required', 'string'],
            'reason' => ['nullable', 'string'],
        ]);
        $domain->transitionAppointment($this->apiUser($request), $id, $validated['status'], $validated['reason'] ?? null);

        return response()->json(['ok' => true]);
    }

    public function updateNotes(Request $request, string $id, ClinicMutationService $mutations): JsonResponse
    {
        $validated = $request->validate(['notes' => ['required', 'string']]);
        $mutations->updateAppointmentNotes($this->apiUser($request), $id, $validated['notes']);

        return response()->json(['ok' => true]);
    }
}