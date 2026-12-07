<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\ApiSession;
use App\Services\DemoAuthService;
use App\Services\DemoRegistrationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AuthController extends Controller
{
    public function register(Request $request, DemoRegistrationService $registration): JsonResponse
    {
        $validated = $request->validate([
            'fullName' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email'],
            'phone' => ['required', 'string', 'max:32'],
            'dateOfBirth' => ['required', 'date'],
            'gender' => ['required', 'in:male,female,other'],
            'password' => ['required', 'string'],
            'language' => ['required', 'in:ar,en'],
            'terms' => ['required', 'boolean'],
            'privacy' => ['required', 'boolean'],
        ]);

        $result = $registration->register($validated);

        return response()->json($result, 201);
    }

    public function forgotPassword(): JsonResponse
    {
        return response()->json(['ok' => true]);
    }

    public function resendVerification(): JsonResponse
    {
        return response()->json(['ok' => true]);
    }

    public function login(Request $request, DemoAuthService $auth): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $payload = $auth->login($validated['email'], $validated['password'], $request);

        return response()->json($payload);
    }

    public function session(Request $request, DemoAuthService $auth): JsonResponse
    {
        /** @var ApiSession $session */
        $session = $request->attributes->get('apiSession');
        $user = $auth->sessionUser($session);
        if (! $user) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED', 'message' => 'UNAUTHENTICATED']], 401);
        }

        return response()->json(['user' => $user]);
    }

    public function logout(Request $request, DemoAuthService $auth): JsonResponse
    {
        /** @var ApiSession|null $session */
        $session = $request->attributes->get('apiSession');
        $auth->logout($session);

        return response()->json(['ok' => true]);
    }
}