<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;

class OpenApiController extends Controller
{
    public function show(): JsonResponse
    {
        return response()->json([
            'openapi' => '3.1.0',
            'info' => [
                'title' => 'Dental Clinic API (Wave 1 demo)',
                'version' => '0.6.0',
                'description' => 'Portfolio snapshot API. Not the full 130-endpoint Wave 1 contract.',
            ],
            'servers' => [['url' => '/api/v1']],
            'paths' => [
                '/health' => ['get' => ['summary' => 'Liveness']],
                '/health/ready' => ['get' => ['summary' => 'Database readiness']],
                '/public/bootstrap' => ['get' => ['summary' => 'Public clinic info']],
                '/auth/login' => ['post' => ['summary' => 'Login']],
                '/clinic-state' => [
                    'get' => ['summary' => 'Full demo state (auth)'],
                    'put' => ['summary' => 'Replace demo state (auth)'],
                ],
                '/patients' => ['get' => ['summary' => 'List patients (auth)']],
                '/appointments' => ['get' => ['summary' => 'List appointments (auth)']],
                '/appointments/{id}/status' => ['patch' => ['summary' => 'Change appointment status (auth)']],
                '/dashboard' => ['get' => ['summary' => 'Dashboard metrics (auth)']],
            ],
        ]);
    }
}