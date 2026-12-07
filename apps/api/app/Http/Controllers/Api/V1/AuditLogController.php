<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\ApiSession;
use App\Services\ClinicStateService;
use App\Services\DemoAuthService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpKernel\Exception\HttpException;

class AuditLogController extends Controller
{
    public function index(Request $request, DemoAuthService $auth, ClinicStateService $state): JsonResponse
    {
        /** @var ApiSession $session */
        $session = $request->attributes->get('apiSession');
        $user = $auth->sessionUser($session);
        if (! $user) {
            throw new HttpException(401, 'UNAUTHENTICATED');
        }
        if (! in_array('audit:read', $user['permissions'] ?? [], true)) {
            throw new HttpException(403, 'FORBIDDEN');
        }

        $audit = $state->get()['audit'] ?? [];

        return response()->json(['data' => $audit]);
    }
}