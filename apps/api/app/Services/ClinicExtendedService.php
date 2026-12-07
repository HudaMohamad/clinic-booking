<?php

namespace App\Services;

use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;

class ClinicExtendedService
{
    public function __construct(private readonly ClinicStateService $state) {}

    /**
     * @param  array<string, mixed>  $user
     * @return array<int, array<string, mixed>>
     */
    public function listStaffUsers(array $user): array
    {
        $this->requirePermission($user, 'users:manage');
        $db = $this->state->get();

        return collect($db['users'] ?? [])
            ->filter(fn (array $u) => ($u['role'] ?? '') !== 'patient')
            ->map(fn (array $u) => $this->toPublic($u, $db))
            ->values()
            ->all();
    }

    /**
     * @param  array<string, mixed>  $user
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function inviteUser(array $user, array $input): array
    {
        $this->requirePermission($user, 'users:manage');
        $db = $this->state->get();
        $email = strtolower(trim((string) $input['email']));
        if (collect($db['users'] ?? [])->contains(fn (array $u) => strtolower($u['email'] ?? '') === $email)) {
            throw new HttpException(409, 'EMAIL_EXISTS');
        }
        $row = [
            'id' => $this->uid('u'),
            'email' => trim((string) $input['email']),
            'password' => '',
            'fullName' => trim((string) $input['fullName']),
            'phone' => $input['phone'] ?? '',
            'role' => $input['role'] ?? 'receptionist',
            'status' => 'pending_verification',
            'language' => $input['language'] ?? 'ar',
            'failedLoginCount' => 0,
            'extraPermissions' => [],
            'version' => 1,
        ];
        $db['users'][] = $row;
        $db['tokens'][] = [
            'id' => $this->uid('tk'),
            'userId' => $row['id'],
            'kind' => 'invite',
            'token' => $this->uid('invite'),
            'expiresAt' => now()->addDays(7)->toIso8601String(),
        ];
        $db['deliveries'] = array_merge([[
            'id' => $this->uid('d'),
            'recipient' => $row['email'],
            'kind' => 'system',
            'status' => 'queued',
            'attempts' => 0,
            'at' => now()->toIso8601String(),
        ]], $db['deliveries'] ?? []);
        $this->pushAudit($db, (string) $user['id'], 'invite_user', 'user', $row['id'], null, null);
        $this->state->save($db);

        return $this->toPublic($row, $db);
    }

    /**
     * @param  array<string, mixed>  $user
     * @param  array<string, mixed>  $patch
     */
    public function updateUser(array $user, string $id, array $patch): array
    {
        $this->requirePermission($user, 'users:manage');
        $db = $this->state->get();
        $index = collect($db['users'] ?? [])->search(fn (array $u) => ($u['id'] ?? '') === $id);
        if ($index === false) {
            throw new HttpException(404, 'NOT_FOUND');
        }
        /** @var array<string, mixed> $row */
        $row = $db['users'][$index];
        if (isset($patch['expectedVersion']) && (int) $patch['expectedVersion'] !== (int) ($row['version'] ?? 1)) {
            throw new HttpException(409, 'VERSION_CONFLICT');
        }
        foreach (['role', 'phone', 'language'] as $key) {
            if (array_key_exists($key, $patch)) {
                $row[$key] = $patch[$key];
            }
        }
        $row['version'] = (int) ($row['version'] ?? 1) + 1;
        $db['users'][$index] = $row;
        $this->pushAudit($db, (string) $user['id'], 'update_user', 'user', $id, null, $patch);
        $this->state->save($db);

        return $this->toPublic($row, $db);
    }

    /**
     * @param  array<string, mixed>  $user
     */
    public function setUserStatus(array $user, string $id, bool $active, string $reason): void
    {
        $this->requirePermission($user, 'users:manage');
        if (strlen(trim($reason)) < 3) {
            throw new HttpException(422, 'REASON_REQUIRED');
        }
        $db = $this->state->get();
        $index = collect($db['users'] ?? [])->search(fn (array $u) => ($u['id'] ?? '') === $id);
        if ($index === false) {
            throw new HttpException(404, 'NOT_FOUND');
        }
        $row = $db['users'][$index];
        if (! $active && ($row['role'] ?? '') === 'admin') {
            $otherAdmins = collect($db['users'] ?? [])
                ->filter(fn (array $u) => ($u['role'] ?? '') === 'admin' && ($u['status'] ?? '') === 'active' && ($u['id'] ?? '') !== $id)
                ->count();
            if ($otherAdmins === 0) {
                throw new HttpException(422, 'LAST_ADMIN');
            }
        }
        $db['users'][$index]['status'] = $active ? 'active' : 'deactivated';
        if (! $active) {
            foreach ($db['sessions'] ?? [] as &$session) {
                if (($session['userId'] ?? '') === $id) {
                    $session['revokedAt'] = now()->toIso8601String();
                }
            }
            unset($session);
        }
        $this->pushAudit($db, (string) $user['id'], $active ? 'reactivate_user' : 'deactivate_user', 'user', $id, null, ['reason' => $reason]);
        $this->state->save($db);
    }

    /**
     * @param  array<string, mixed>  $user
     */
    public function sendUserReset(array $user, string $id): void
    {
        $this->requirePermission($user, 'users:manage');
        $db = $this->state->get();
        $account = collect($db['users'] ?? [])->firstWhere('id', $id);
        if (! $account) {
            throw new HttpException(404, 'NOT_FOUND');
        }
        $db['tokens'][] = [
            'id' => $this->uid('tk'),
            'userId' => $id,
            'kind' => 'password_reset',
            'token' => $this->uid('reset'),
            'expiresAt' => now()->addHours(2)->toIso8601String(),
        ];
        $db['deliveries'] = array_merge([[
            'id' => $this->uid('d'),
            'recipient' => $account['email'],
            'kind' => 'system',
            'status' => 'queued',
            'attempts' => 0,
            'at' => now()->toIso8601String(),
        ]], $db['deliveries'] ?? []);
        $this->state->save($db);
    }

    /**
     * @param  array<string, mixed>  $user
     * @return array<string, array<int, string>>
     */
    public function roleMatrix(array $user): array
    {
        $this->requirePermission($user, 'roles:manage');

        return $this->state->get()['roleGrants'] ?? [];
    }

    /**
     * @param  array<string, mixed>  $user
     * @param  array<int, string>  $codes
     */
    public function setRoleGroup(array $user, string $role, array $codes, bool $enabled): array
    {
        $this->requirePermission($user, 'roles:manage');
        $db = $this->state->get();
        $grants = collect($db['roleGrants'][$role] ?? []);
        if (! $enabled && $role === 'admin' && in_array('users:manage', $codes, true)) {
            throw new HttpException(422, 'LAST_ADMIN');
        }
        foreach ($codes as $code) {
            $grants = $enabled ? $grants->push($code)->unique() : $grants->reject(fn ($c) => $c === $code);
        }
        $db['roleGrants'][$role] = $grants->values()->all();
        $this->pushAudit($db, (string) $user['id'], 'update_role', 'role', $role, null, ['codes' => $codes, 'enabled' => $enabled]);
        $this->state->save($db);

        return $db['roleGrants'];
    }

    /**
     * @param  array<string, mixed>  $user
     */
    public function setManager(array $user, string $id, bool $enabled): void
    {
        $this->requirePermission($user, 'users:manage');
        $db = $this->state->get();
        $index = collect($db['users'] ?? [])->search(fn (array $u) => ($u['id'] ?? '') === $id);
        if ($index === false) {
            throw new HttpException(404, 'NOT_FOUND');
        }
        $holders = collect($db['users'] ?? [])
            ->filter(fn (array $u) => in_array('manager:approve', $u['extraPermissions'] ?? [], true) && ($u['status'] ?? '') === 'active');
        if (! $enabled && $holders->count() <= 1 && $holders->contains(fn (array $u) => ($u['id'] ?? '') === $id)) {
            throw new HttpException(422, 'LAST_MANAGER');
        }
        $extra = array_values(array_filter(
            $db['users'][$index]['extraPermissions'] ?? [],
            fn (string $c) => ! in_array($c, ['manager:approve', 'manager:override'], true),
        ));
        if ($enabled) {
            $extra[] = 'manager:approve';
            $extra[] = 'manager:override';
        }
        $db['users'][$index]['extraPermissions'] = $extra;
        $this->pushAudit($db, (string) $user['id'], $enabled ? 'grant_manager' : 'revoke_manager', 'user', $id, null, null);
        $this->state->save($db);
    }

    /**
     * @param  array<string, mixed>  $user
     * @return array<int, array<string, mixed>>
     */
    public function listTemplates(array $user): array
    {
        $this->requirePermission($user, 'templates:manage');

        return $this->state->get()['templates'] ?? [];
    }

    /**
     * @param  array<string, mixed>  $user
     * @param  array<string, mixed>  $template
     */
    public function saveTemplate(array $user, array $template): array
    {
        $this->requirePermission($user, 'templates:manage');
        $db = $this->state->get();
        $found = false;
        foreach ($db['templates'] ?? [] as &$row) {
            if (($row['code'] ?? '') === ($template['code'] ?? '') && ($row['language'] ?? '') === ($template['language'] ?? '')) {
                $row = array_merge($row, $template);
                $found = true;
                break;
            }
        }
        unset($row);
        if (! $found) {
            $db['templates'][] = $template;
        }
        $this->pushAudit($db, (string) $user['id'], 'update_template', 'template', (string) ($template['code'] ?? ''), null, null);
        $this->state->save($db);

        return $template;
    }

    /**
     * @param  array<string, mixed>  $user
     * @param  array<string, mixed>  $input
     */
    public function saveService(array $user, array $input): array
    {
        $this->requirePermission($user, 'catalog:manage');
        $db = $this->state->get();
        $code = strtolower((string) ($input['code'] ?? ''));
        if (collect($db['services'] ?? [])->contains(
            fn (array $s) => strtolower($s['code'] ?? '') === $code && ($s['id'] ?? '') !== ($input['id'] ?? ''),
        )) {
            throw new HttpException(422, 'DUPLICATE_CODE');
        }
        if (! empty($input['id'])) {
            $index = collect($db['services'] ?? [])->search(fn (array $s) => ($s['id'] ?? '') === $input['id']);
            if ($index === false) {
                throw new HttpException(404, 'NOT_FOUND');
            }
            $db['services'][$index] = array_merge($db['services'][$index], $input);
            $this->pushAudit($db, (string) $user['id'], 'update_service', 'service', (string) $input['id'], null, null);
            $this->state->save($db);

            return $db['services'][$index];
        }
        $row = [
            'id' => $this->uid('sv'),
            'categoryId' => $input['categoryId'] ?? ($db['categories'][0]['id'] ?? 'cat-diag'),
            'descriptionAr' => $input['descriptionAr'] ?? null,
            'descriptionEn' => $input['descriptionEn'] ?? null,
            'priceMinor' => $input['priceMinor'] ?? 0,
            'durationMin' => $input['durationMin'] ?? 30,
            'online' => ! empty($input['online']),
            'requiresApproval' => ! empty($input['requiresApproval']),
            'active' => ($input['active'] ?? true) !== false,
            'code' => $input['code'],
            'nameAr' => $input['nameAr'],
            'nameEn' => $input['nameEn'],
        ];
        $db['services'][] = $row;
        $this->pushAudit($db, (string) $user['id'], 'create_service', 'service', $row['id'], null, null);
        $this->state->save($db);

        return $row;
    }

    /**
     * @param  array<string, mixed>  $user
     */
    public function saveCategory(array $user, array $input): array
    {
        $this->requirePermission($user, 'catalog:manage');
        $db = $this->state->get();
        if (! empty($input['id'])) {
            $index = collect($db['categories'] ?? [])->search(fn (array $c) => ($c['id'] ?? '') === $input['id']);
            if ($index === false) {
                throw new HttpException(404, 'NOT_FOUND');
            }
            $db['categories'][$index] = array_merge($db['categories'][$index], $input);
            $this->state->save($db);

            return $db['categories'][$index];
        }
        $row = [
            'id' => $this->uid('cat'),
            'sort' => $input['sort'] ?? count($db['categories'] ?? []) + 1,
            'active' => ($input['active'] ?? true) !== false,
            'nameAr' => $input['nameAr'],
            'nameEn' => $input['nameEn'],
        ];
        $db['categories'][] = $row;
        $this->state->save($db);

        return $row;
    }

    /**
     * @param  array<string, mixed>  $user
     */
    public function savePackage(array $user, array $input): void
    {
        $this->requirePermission($user, 'catalog:manage');
        $db = $this->state->get();
        $index = collect($db['packages'] ?? [])->search(fn (array $p) => ($p['id'] ?? '') === ($input['id'] ?? ''));
        if ($index !== false) {
            $db['packages'][$index] = $input;
        } else {
            $input['id'] = $input['id'] ?? $this->uid('pkg');
            $db['packages'][] = $input;
        }
        $this->state->save($db);
    }

    /**
     * @param  array<string, mixed>  $user
     */
    public function saveDiscount(array $user, array $input): void
    {
        $this->requirePermission($user, 'catalog:manage');
        $db = $this->state->get();
        $index = collect($db['discounts'] ?? [])->search(fn (array $d) => ($d['id'] ?? '') === ($input['id'] ?? ''));
        if ($index !== false) {
            $db['discounts'][$index] = $input;
        } else {
            $input['id'] = $input['id'] ?? $this->uid('dc');
            $db['discounts'][] = $input;
        }
        $this->state->save($db);
    }

    /**
     * @param  array<string, mixed>  $user
     * @param  array<int, string>  $ids
     */
    public function flagAppointmentsReschedule(array $user, array $ids): void
    {
        $this->requirePermission($user, 'schedules:manage');
        $db = $this->state->get();
        foreach ($db['appointments'] ?? [] as &$appointment) {
            if (in_array($appointment['id'] ?? '', $ids, true)) {
                $appointment['needsReschedule'] = true;
            }
        }
        unset($appointment);
        $this->state->save($db);
    }

    /**
     * @param  array<string, mixed>  $user
     */
    public function addAssistant(array $user, array $input): array
    {
        $this->requirePermission($user, 'staff:manage');
        $db = $this->state->get();
        $row = ['id' => $this->uid('as'), ...$input];
        $db['assistants'][] = $row;
        $this->state->save($db);

        return $row;
    }

    /**
     * @param  array<string, mixed>  $user
     * @param  array<int, string>  $serviceIds
     */
    public function saveDentistServices(array $user, string $dentistId, array $serviceIds): void
    {
        $this->requirePermission($user, 'schedules:manage');
        $db = $this->state->get();
        $db['dentistServices'] = collect($db['dentistServices'] ?? [])
            ->reject(fn (array $row) => ($row['dentistId'] ?? '') === $dentistId)
            ->merge(collect($serviceIds)->map(fn (string $serviceId) => ['dentistId' => $dentistId, 'serviceId' => $serviceId]))
            ->values()
            ->all();
        $this->state->save($db);
    }

    /**
     * @param  array<string, mixed>  $user
     * @return array<string, mixed>
     */
    public function addSpecialization(array $user, string $nameAr, string $nameEn): array
    {
        $this->requirePermission($user, 'staff:manage');
        $db = $this->state->get();
        $row = ['id' => $this->uid('sp'), 'nameAr' => $nameAr, 'nameEn' => $nameEn];
        $db['specializations'][] = $row;
        $this->state->save($db);

        return $row;
    }

    /**
     * @param  array<string, mixed>  $user
     * @return array<int, array<string, mixed>>
     */
    public function scheduleOverview(array $user): array
    {
        $this->requirePermission($user, 'schedules:read');
        $db = $this->state->get();
        $now = now()->toIso8601String();

        return collect($db['staff'] ?? [])
            ->filter(fn (array $s) => ! empty($s['isDentist']))
            ->map(function (array $dentist) use ($db, $now) {
                $rows = collect($db['schedules'] ?? [])
                    ->filter(fn (array $r) => ($r['dentistId'] ?? '') === ($dentist['id'] ?? '') && ($r['kind'] ?? '') === 'work');
                $nextOff = collect($db['exceptions'] ?? [])
                    ->filter(fn (array $e) => ($e['dentistId'] ?? '') === ($dentist['id'] ?? '') && ($e['endsAt'] ?? '') >= $now)
                    ->sortBy('startsAt')
                    ->first();

                return [
                    'dentist' => $dentist,
                    'hasHours' => $rows->isNotEmpty(),
                    'nextOff' => $nextOff,
                ];
            })
            ->values()
            ->all();
    }

    /**
     * @param  array<string, mixed>  $row
     * @param  array<string, mixed>  $db
     * @return array<string, mixed>
     */
    private function toPublic(array $row, array $db): array
    {
        $role = $row['role'] ?? 'patient';
        $grants = $db['roleGrants'][$role] ?? [];

        return [
            'id' => $row['id'],
            'email' => $row['email'],
            'fullName' => $row['fullName'],
            'phone' => $row['phone'] ?? '',
            'role' => $role,
            'language' => $row['language'] ?? 'ar',
            'emailVerifiedAt' => $row['emailVerifiedAt'] ?? null,
            'patientId' => $row['patientId'] ?? null,
            'staffId' => $row['staffId'] ?? null,
            'permissions' => array_values(array_unique([...$grants, ...($row['extraPermissions'] ?? [])])),
            'status' => $row['status'] ?? 'active',
            'address' => $row['address'] ?? null,
            'emergencyName' => $row['emergencyName'] ?? null,
            'emergencyPhone' => $row['emergencyPhone'] ?? null,
            'emergencyRelationship' => $row['emergencyRelationship'] ?? null,
            'version' => $row['version'] ?? 1,
            'lastLoginAt' => $row['lastLoginAt'] ?? null,
        ];
    }

    /**
     * @param  array<string, mixed>  $user
     */
    private function requirePermission(array $user, string $code): void
    {
        if (! in_array($code, $user['permissions'] ?? [], true)) {
            throw new HttpException(403, 'FORBIDDEN');
        }
    }

  private function uid(string $prefix): string
    {
        return $prefix.'-'.Str::lower(Str::random(8));
    }

    /**
     * @param  array<string, mixed>  $db
     */
    private function pushAudit(array &$db, string $actorId, string $action, string $entityType, ?string $entityId, ?array $after): void
    {
        $db['audit'][] = [
            'id' => 'au-'.Str::random(8),
            'at' => now()->toIso8601String(),
            'actorId' => $actorId,
            'action' => $action,
            'entityType' => $entityType,
            'entityId' => $entityId,
            'patientId' => null,
            'result' => 'success',
            'ip' => '127.0.0.1',
            'browser' => 'api',
            'before' => null,
            'after' => $after,
        ];
    }
}