<?php

namespace App\Http\Controllers\Api\V1\Concerns;

use App\Models\ApiSession;
use App\Services\DemoAuthService;
use Illuminate\Http\Request;
use Symfony\Component\HttpKernel\Exception\HttpException;

trait ResolvesApiUser
{
    /**
     * @return array<string, mixed>
     */
    protected function apiUser(Request $request): array
    {
        /** @var ApiSession|null $session */
        $session = $request->attributes->get('apiSession');
        $user = app(DemoAuthService::class)->sessionUser($session);
        if (! $user) {
            throw new HttpException(401, 'UNAUTHENTICATED');
        }

        return $user;
    }

    /**
     * @param  array<string, mixed>  $user
     */
    protected function requirePermission(array $user, string $code): void
    {
        if (! in_array($code, $user['permissions'] ?? [], true)) {
            throw new HttpException(403, 'FORBIDDEN');
        }
    }
}