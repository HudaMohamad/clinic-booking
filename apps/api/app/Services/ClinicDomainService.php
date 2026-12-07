<?php

namespace App\Services;

use Carbon\Carbon;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;

class ClinicDomainService
{
    public function __construct(private readonly ClinicStateService $state) {}

    /**
     * @param  array<string, mixed>  $user
     * @param  array<string, mixed>  $filters
     * @return array<int, array<string, mixed>>
     */
    public function listPatients(array $user, array $filters): array
    {
        $this->requirePermission($user, 'patients:read');
        $db = $this->state->get();
        $needle = $this->normalize($filters['q'] ?? '');
        $status = $filters['status'] ?? 'active';
        $minors = ! empty($filters['minors']);

        return collect($db['patients'] ?? [])
            ->filter(fn (array $p) => $this->canSeePatient($user, $p['id'] ?? '', $db))
            ->filter(fn (array $p) => $status === 'archived' ? ! empty($p['archivedAt']) : empty($p['archivedAt']))
            ->filter(function (array $p) use ($minors, $db) {
                if (! $minors) {
                    return true;
                }
                $threshold = (int) ($db['settings']['minorAge'] ?? 18);

                return Carbon::parse($p['dateOfBirth'] ?? '2000-01-01')->age < $threshold;
            })
            ->filter(function (array $p) use ($needle) {
                if ($needle === '') {
                    return true;
                }
                foreach ([$p['fullName'] ?? '', $p['altName'] ?? '', $p['phone'] ?? '', $p['fileNumber'] ?? '', $p['email'] ?? ''] as $value) {
                    if ($value && str_contains($this->normalize($value), $needle)) {
                        return true;
                    }
                }

                return false;
            })
            ->values()
            ->all();
    }

    /**
     * @param  array<string, mixed>  $user
     * @return array<string, mixed>
     */
    public function getPatient(array $user, string $id): array
    {
        $own = ($user['role'] ?? '') === 'patient' && ($user['patientId'] ?? '') === $id;
        if (! $own) {
            $this->requirePermission($user, 'patients:read');
        }
        $db = $this->state->get();
        if (! $own && ! $this->canSeePatient($user, $id, $db)) {
            throw new HttpException(404, 'NOT_FOUND');
        }
        $patient = collect($db['patients'] ?? [])->firstWhere('id', $id);
        if (! $patient) {
            throw new HttpException(404, 'NOT_FOUND');
        }

        return [
            ...$patient,
            'guardians' => collect($db['guardians'] ?? [])->where('patientId', $id)->values()->all(),
            'appointments' => collect($db['appointments'] ?? [])
                ->where('patientId', $id)
                ->sortBy('startsAt')
                ->values()
                ->all(),
        ];
    }

    /**
     * @param  array<string, mixed>  $user
     * @return array<int, array<string, mixed>>
     */
    public function searchPatients(array $user, string $query): array
    {
        $this->requirePermission($user, 'patients:search');
        $needle = $this->normalize($query);
        if ($needle === '') {
            return [];
        }
        $db = $this->state->get();

        return collect($db['patients'] ?? [])
            ->filter(fn (array $p) => $this->canSeePatient($user, $p['id'] ?? '', $db) && empty($p['archivedAt']))
            ->filter(function (array $p) use ($needle) {
                foreach ([$p['fullName'] ?? '', $p['altName'] ?? '', $p['phone'] ?? '', $p['fileNumber'] ?? '', $p['email'] ?? ''] as $value) {
                    if ($value && str_contains($this->normalize($value), $needle)) {
                        return true;
                    }
                }

                return false;
            })
            ->take(8)
            ->map(fn (array $p) => [
                'id' => $p['id'],
                'fullName' => $p['fullName'],
                'altName' => $p['altName'] ?? null,
                'fileNumber' => $p['fileNumber'],
                'phone' => $p['phone'],
            ])
            ->values()
            ->all();
    }

    /**
     * @param  array<string, mixed>  $user
     * @param  array<string, mixed>  $filters
     * @return array<int, array<string, mixed>>
     */
    /**
     * @param  array<string, mixed>  $user
     * @return array<string, mixed>
     */
    public function getAppointment(array $user, string $id): array
    {
        $this->requirePermission($user, 'appointments:read');
        $db = $this->state->get();
        $item = collect($db['appointments'] ?? [])->firstWhere('id', $id);
        if (! $item) {
            throw new HttpException(404, 'NOT_FOUND');
        }

        return [
            ...$item,
            'history' => collect($db['history'] ?? [])->where('appointmentId', $id)->values()->all(),
        ];
    }

    /**
     * @param  array<string, mixed>  $user
     * @param  array<string, mixed>  $filters
     * @return array<int, array<string, mixed>>
     */
    public function listAppointments(array $user, array $filters): array
    {
        $this->requirePermission($user, 'appointments:read');
        $db = $this->state->get();
        $dentistIds = $filters['dentistIds'] ?? null;
        if (($user['role'] ?? '') === 'dentist' && ! empty($user['staffId'])) {
            $dentistIds = [$user['staffId']];
        }
        if (($user['role'] ?? '') === 'assistant') {
            $dentistIds = $this->assistantDentists($user, $db);
        }

        return collect($db['appointments'] ?? [])
            ->filter(fn (array $a) => ! $dentistIds || in_array($a['dentistId'] ?? '', $dentistIds, true))
            ->filter(fn (array $a) => ! empty($filters['includeCancelled']) || ($a['status'] ?? '') !== 'cancelled')
            ->filter(fn (array $a) => empty($filters['statuses']) || in_array($a['status'] ?? '', $filters['statuses'], true))
            ->filter(function (array $a) use ($filters) {
                if (empty($filters['serviceId'])) {
                    return true;
                }

                return collect($a['services'] ?? [])->contains('serviceId', $filters['serviceId']);
            })
            ->filter(fn (array $a) => empty($filters['from']) || ($a['startsAt'] ?? '') >= $filters['from'])
            ->filter(fn (array $a) => empty($filters['to']) || ($a['startsAt'] ?? '') < $filters['to'])
            ->sortBy('startsAt')
            ->values()
            ->all();
    }

    /**
     * @param  array<string, mixed>  $user
     */
    public function transitionAppointment(array $user, string $id, string $to, ?string $reason): void
    {
        $db = $this->state->get();
        $appointments = &$db['appointments'];
        $index = collect($appointments)->search(fn (array $a) => ($a['id'] ?? '') === $id);
        if ($index === false) {
            throw new HttpException(404, 'NOT_FOUND');
        }
        /** @var array<string, mixed> $appointment */
        $appointment = $appointments[$index];

        $manager = in_array('manager:approve', $user['permissions'] ?? [], true);
        $manage = in_array('appointments:manage', $user['permissions'] ?? [], true);
        $dentist = ($user['staffId'] ?? '') === ($appointment['dentistId'] ?? '') && ($user['role'] ?? '') === 'dentist';
        $assistant = ($user['role'] ?? '') === 'assistant' && in_array($appointment['dentistId'] ?? '', $this->assistantDentists($user, $db), true);
        $grace = strtotime($appointment['startsAt'] ?? 'now') + ((int) ($db['settings']['noShowGraceMinutes'] ?? 15) * 60);

        $allowed =
            ($manager && $reason && strlen(trim($reason)) >= 3) ||
            ($manage && ($appointment['status'] ?? '') === 'pending' && in_array($to, ['confirmed', 'cancelled'], true)) ||
            ($manage && ($appointment['status'] ?? '') === 'confirmed' && in_array($to, ['checked_in', 'cancelled'], true)) ||
            (($dentist || $assistant || $manage) && ($appointment['status'] ?? '') === 'checked_in' && $to === 'in_progress') ||
            ($manage && ($appointment['status'] ?? '') === 'checked_in' && $to === 'cancelled') ||
            ($dentist && ($appointment['status'] ?? '') === 'in_progress' && $to === 'completed') ||
            (($manage || $dentist || $assistant) && $to === 'no_show' && time() >= $grace && in_array($appointment['status'] ?? '', ['confirmed', 'checked_in'], true));

        if (! $allowed) {
            throw new HttpException(403, 'FORBIDDEN');
        }
        if (in_array($to, ['cancelled', 'no_show'], true) && ! trim((string) $reason)) {
            throw new HttpException(422, 'REASON_REQUIRED');
        }

        $from = $appointment['status'] ?? '';
        $appointment['status'] = $to;
        $appointment['version'] = (int) ($appointment['version'] ?? 1) + 1;
        $appointments[$index] = $appointment;

        if ($to === 'no_show') {
            foreach ($db['patients'] as &$patient) {
                if (($patient['id'] ?? '') === ($appointment['patientId'] ?? '')) {
                    $patient['noShowCount'] = (int) ($patient['noShowCount'] ?? 0) + 1;
                    if ($patient['noShowCount'] >= (int) ($db['settings']['noShowLimit'] ?? 3)) {
                        $patient['onlineBookingRestricted'] = true;
                    }
                    break;
                }
            }
            unset($patient);
        }

        $db['history'][] = [
            'id' => 'hs-'.Str::random(8),
            'appointmentId' => $id,
            'from' => $from,
            'to' => $to,
            'at' => now()->toIso8601String(),
            'by' => $user['id'],
            'reason' => $reason,
        ];

        $this->pushAudit($db, $user['id'], 'appointment_status', 'appointment', $id, $appointment['patientId'] ?? null, ['status' => $from], ['status' => $to, 'reason' => $reason]);
        $this->state->save($db);
    }

    /**
     * @param  array<string, mixed>  $user
     * @return array<int, array<string, mixed>>
     */
    public function listNotifications(array $user): array
    {
        $db = $this->state->get();

        return collect($db['notifications'] ?? [])
            ->where('userId', $user['id'])
            ->values()
            ->all();
    }

  public function notificationCount(array $user): int
    {
        return collect($this->listNotifications($user))->filter(fn (array $n) => empty($n['isRead']))->count();
    }

    public function markNotificationRead(array $user, string $id): void
    {
        $db = $this->state->get();
        foreach ($db['notifications'] as &$row) {
            if (($row['id'] ?? '') === $id && ($row['userId'] ?? '') === $user['id']) {
                $row['isRead'] = true;
                break;
            }
        }
        unset($row);
        $this->state->save($db);
    }

    public function markAllNotificationsRead(array $user): void
    {
        $db = $this->state->get();
        foreach ($db['notifications'] as &$row) {
            if (($row['userId'] ?? '') === $user['id']) {
                $row['isRead'] = true;
            }
        }
        unset($row);
        $this->state->save($db);
    }

    /**
     * @param  array<string, mixed>  $user
     * @return array<int, array<string, mixed>>
     */
    public function listStaff(array $user): array
    {
        $this->requirePermission($user, 'staff:read');
        $db = $this->state->get();

        return collect($db['staff'] ?? [])
            ->map(fn (array $row) => [
                ...$row,
                'user' => collect($db['users'] ?? [])->firstWhere('id', $row['userId'] ?? ''),
            ])
            ->values()
            ->all();
    }

    /**
     * @param  array<string, mixed>  $user
     * @return array<string, mixed>
     */
    public function catalog(array $user): array
    {
        $this->requirePermission($user, 'catalog:read');
        $db = $this->state->get();

        return [
            'categories' => $db['categories'] ?? [],
            'services' => $db['services'] ?? [],
            'packages' => $db['packages'] ?? [],
            'discounts' => $db['discounts'] ?? [],
            'specializations' => $db['specializations'] ?? [],
            'dentistServices' => $db['dentistServices'] ?? [],
        ];
    }

    /**
     * @param  array<string, mixed>  $user
     */
    public function settings(array $user): array
    {
        $this->requirePermission($user, 'settings:read');

        return $this->state->get()['settings'] ?? [];
    }

    /**
     * @param  array<string, mixed>  $user
     */
    public function listWaiting(array $user): array
    {
        $this->requirePermission($user, 'waitlist:manage');

        return collect($this->state->get()['waiting'] ?? [])
            ->sortBy('joinedAt')
            ->values()
            ->all();
    }

    /**
     * @param  array<string, mixed>  $user
     */
    public function listClaims(array $user): array
    {
        $this->requirePermission($user, 'patients:read');

        return $this->state->get()['claims'] ?? [];
    }

    /**
     * @param  array<string, mixed>  $user
     */
    public function listGuardians(array $user): array
    {
        $this->requirePermission($user, 'guardians:manage');

        return $this->state->get()['guardians'] ?? [];
    }

    /**
     * @param  array<string, mixed>  $user
     * @return array<string, mixed>
     */
    public function getDentistSchedule(array $user, string $dentistId): array
    {
        $this->requirePermission($user, 'schedules:read');
        $db = $this->state->get();
        $dentist = collect($db['staff'] ?? [])->first(fn (array $s) => ($s['id'] ?? '') === $dentistId && ! empty($s['isDentist']));
        if (! $dentist) {
            throw new HttpException(404, 'NOT_FOUND');
        }

        return [
            'dentist' => $dentist,
            'rows' => collect($db['schedules'] ?? [])->where('dentistId', $dentistId)->values()->all(),
            'exceptions' => collect($db['exceptions'] ?? [])->where('dentistId', $dentistId)->values()->all(),
            'assistants' => collect($db['assistants'] ?? [])->where('dentistId', $dentistId)->values()->all(),
            'services' => collect($db['dentistServices'] ?? [])->where('dentistId', $dentistId)->pluck('serviceId')->all(),
            'version' => $db['scheduleVersion'][$dentistId] ?? 1,
        ];
    }

    /**
     * @param  array<string, mixed>  $user
     * @param  array<string, mixed>  $db
     */
    private function canSeePatient(array $user, string $patientId, array $db): bool
    {
        $role = $user['role'] ?? '';
        if ($role === 'dentist') {
            return false;
        }
        if ($role === 'patient') {
            return ($user['patientId'] ?? '') === $patientId;
        }
        if ($role === 'assistant') {
            $dentists = $this->assistantDentists($user, $db);

            return collect($db['appointments'] ?? [])->contains(
                fn (array $a) => ($a['patientId'] ?? '') === $patientId && in_array($a['dentistId'] ?? '', $dentists, true),
            );
        }

        return in_array($role, ['admin', 'receptionist', 'accountant'], true);
    }

    /**
     * @param  array<string, mixed>  $user
     * @param  array<string, mixed>  $db
     * @return array<int, string>
     */
    private function assistantDentists(array $user, array $db): array
    {
        $today = Carbon::now($db['settings']['timeZone'] ?? 'Asia/Damascus')->format('Y-m-d');

        return collect($db['assistants'] ?? [])
            ->filter(fn (array $row) => ($row['assistantStaffId'] ?? '') === ($user['staffId'] ?? '')
                && (empty($row['validTo']) || $row['validTo'] >= $today))
            ->pluck('dentistId')
            ->all();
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

    private function normalize(string $value): string
    {
        return Str::lower(trim($value));
    }

    /**
     * @param  array<string, mixed>  $db
     * @param  array<string, mixed>|null  $before
     * @param  array<string, mixed>|null  $after
     */
    private function pushAudit(array &$db, string $actorId, string $action, string $entityType, ?string $entityId, ?string $patientId, ?array $before, ?array $after): void
    {
        $db['audit'][] = [
            'id' => 'au-'.Str::random(8),
            'at' => now()->toIso8601String(),
            'actorId' => $actorId,
            'action' => $action,
            'entityType' => $entityType,
            'entityId' => $entityId,
            'patientId' => $patientId,
            'result' => 'success',
            'ip' => '127.0.0.1',
            'browser' => 'api',
            'before' => $before,
            'after' => $after,
        ];
    }
}