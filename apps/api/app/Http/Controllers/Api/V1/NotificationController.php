<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\V1\Concerns\ResolvesApiUser;
use App\Http\Controllers\Controller;
use App\Services\ClinicDomainService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class NotificationController extends Controller
{
    use ResolvesApiUser;

    public function index(Request $request, ClinicDomainService $domain): JsonResponse
    {
        $user = $this->apiUser($request);

        return response()->json([
            'data' => $domain->listNotifications($user),
            'unread' => $domain->notificationCount($user),
        ]);
    }

    public function markRead(Request $request, string $id, ClinicDomainService $domain): JsonResponse
    {
        $domain->markNotificationRead($this->apiUser($request), $id);

        return response()->json(['ok' => true]);
    }

    public function markAllRead(Request $request, ClinicDomainService $domain): JsonResponse
    {
        $domain->markAllNotificationsRead($this->apiUser($request));

        return response()->json(['ok' => true]);
    }
}