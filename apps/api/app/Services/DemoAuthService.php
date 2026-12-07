<?php

namespace App\Services;

use App\Models\ApiSession;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;

class DemoAuthService
{
    public function __construct(private readonly ClinicStateService $state) {}

    /**
     * @return array{user: array<string, mixed>, token: string, csrfToken: string, sessionId: string, expiresAt: string}
     */
    public function login(string $email, string $password, Request $request): array
    {
        $db = $this->state->get();
        $needle = Str::lower(trim($email));
        $user = collect($db['users'] ?? [])->first(
            fn (array $row) => Str::lower($row['email'] ?? '') === $needle,
        );

        if (! $user || in_array($user['status'] ?? '', ['deactivated', 'pending_verification'], true)) {
            $this->auditLogin($db, is_array($user) ? ($user['id'] ?? 'unknown') : 'unknown', 'denied');
            $this->state->save($db);
            throw new HttpException(401, 'INVALID_CREDENTIALS');
        }

        if (! empty($user['lockedUntil']) && strtotime($user['lockedUntil']) > time()) {
            throw new HttpException(429, 'THROTTLED');
        }

        if (($user['password'] ?? '') !== $password) {
            $user['failedLoginCount'] = ($user['failedLoginCount'] ?? 0) + 1;
            if ($user['failedLoginCount'] >= 5) {
                $user['lockedUntil'] = now()->addMinutes(10)->toIso8601String();
            }
            $this->replaceUser($db, $user);
            $this->auditLogin($db, $user['id'], 'denied');
            $this->state->save($db);
            if (! empty($user['lockedUntil'])) {
                throw new HttpException(429, 'THROTTLED');
            }
            throw new HttpException(401, 'INVALID_CREDENTIALS');
        }

        $user['failedLoginCount'] = 0;
        unset($user['lockedUntil']);
        $user['lastLoginAt'] = now()->toIso8601String();
        $this->replaceUser($db, $user);
        $this->auditLogin($db, $user['id'], 'success');
        $this->state->save($db);

        $absoluteHours = (int) ($db['settings']['absoluteHours'] ?? 12);
        $session = ApiSession::issue(
            $user['id'],
            Str::limit($request->userAgent() ?? 'api', 180, ''),
            $request->ip() ?? '127.0.0.1',
            $absoluteHours,
        );

        return [
            'user' => $this->toPublic($db, $user),
            'token' => $session->token,
            'csrfToken' => $session->csrf_token,
            'sessionId' => $session->id,
            'expiresAt' => $session->expires_at->toIso8601String(),
        ];
    }

  public function logout(?ApiSession $session): void
    {
        if ($session && $session->isActive()) {
            $session->revoked_at = now();
            $session->save();
        }
    }

    /**
     * @return array<string, mixed>|null
     */
    public function sessionUser(?ApiSession $session): ?array
    {
        if (! $session?->isActive()) {
            return null;
        }

        $db = $this->state->get();
        $user = collect($db['users'] ?? [])->firstWhere('id', $session->user_id);
        if (! $user || ($user['status'] ?? '') !== 'active') {
            return null;
        }

        return [
            ...$this->toPublic($db, $user),
            'csrfToken' => $session->csrf_token,
            'sessionId' => $session->id,
            'expiresAt' => $session->expires_at->toIso8601String(),
        ];
    }

    /**
     * @param  array<string, mixed>  $db
     * @param  array<string, mixed>  $user
     * @return array<string, mixed>
     */
    private function toPublic(array $db, array $user): array
    {
        $role = $user['role'];
        $grants = $db['roleGrants'][$role] ?? [];
        $extra = $user['extraPermissions'] ?? [];

        return [
            'id' => $user['id'],
            'email' => $user['email'],
            'fullName' => $user['fullName'],
            'phone' => $user['phone'] ?? '',
            'role' => $role,
            'language' => $user['language'] ?? 'ar',
            'emailVerifiedAt' => $user['emailVerifiedAt'] ?? null,
            'patientId' => $user['patientId'] ?? null,
            'staffId' => $user['staffId'] ?? null,
            'permissions' => array_values(array_unique([...$grants, ...$extra])),
            'status' => $user['status'],
            'address' => $user['address'] ?? null,
            'emergencyName' => $user['emergencyName'] ?? null,
            'emergencyPhone' => $user['emergencyPhone'] ?? null,
            'emergencyRelationship' => $user['emergencyRelationship'] ?? null,
            'version' => $user['version'] ?? 1,
            'lastLoginAt' => $user['lastLoginAt'] ?? null,
        ];
    }

    /**
     * @param  array<string, mixed>  $db
     * @param  array<string, mixed>  $user
     */
    private function replaceUser(array &$db, array $user): void
    {
        $db['users'] = collect($db['users'] ?? [])
            ->map(fn (array $row) => $row['id'] === $user['id'] ? $user : $row)
            ->values()
            ->all();
    }

    /**
     * @param  array<string, mixed>  $db
     */
    private function auditLogin(array &$db, string $actorId, string $result): void
    {
        $db['audit'] ??= [];
        array_unshift($db['audit'], [
            'id' => 'au-'.Str::random(8),
            'at' => now()->toIso8601String(),
            'actorId' => $actorId,
            'action' => 'login',
            'entityType' => 'session',
            'result' => $result,
            'ip' => '127.0.0.1',
            'browser' => 'api',
        ]);
    }
}