<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\V1\Concerns\ResolvesApiUser;
use App\Http\Controllers\Controller;
use App\Services\ClinicScheduleService;
use App\Services\ClinicStateService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpKernel\Exception\HttpException;

class SlotController extends Controller
{
    use ResolvesApiUser;

    public function index(Request $request, ClinicStateService $state, ClinicScheduleService $schedule): JsonResponse
    {
        $user = $this->apiUser($request);
        if (! in_array('appointments:read', $user['permissions'] ?? [], true)
            && ! in_array('appointments:book', $user['permissions'] ?? [], true)) {
            throw new HttpException(403, 'FORBIDDEN');
        }
        $validated = $request->validate([
            'date' => ['required', 'string'],
            'durationMin' => ['required', 'integer', 'min:15'],
            'dentistId' => ['nullable', 'string'],
            'ignoreId' => ['nullable', 'string'],
        ]);
        $db = $state->get();
        $data = $schedule->listSlots(
            $db,
            $validated['date'],
            $validated['durationMin'],
            $validated['dentistId'] ?? null,
            $validated['ignoreId'] ?? null,
        );

        return response()->json(['data' => $data]);
    }
}