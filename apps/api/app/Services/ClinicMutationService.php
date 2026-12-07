<?php

namespace App\Services;

use Carbon\Carbon;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;

class ClinicMutationService
{
    public function __construct(
        private readonly ClinicStateService $state,
        private readonly ClinicScheduleService $schedule,
    ) {}

    /**
     * @param  array<string, mixed>  $user
     * @param  array<string, mixed>  $input
     * @return array{created: array<int, array<string, mixed>>, skipped: array<int, string>}
     */
    public function bookAppointment(array $user, array $input, bool $portal = false): array
    {
        if (! $portal) {
            $this->requirePermission($user, 'appointments:book');
        } else {
            $this->assertPortalBook($user, (string) ($input['patientId'] ?? ''));
        }

        $db = $this->state->get();
        $key = (string) ($input['idempotencyKey'] ?? '');
        if ($key !== '' && ! empty($db['idempotency'][$key])) {
            $found = collect($db['appointments'] ?? [])->firstWhere('id', $db['idempotency'][$key]);

            return ['created' => $found ? [$found] : [], 'skipped' => []];
        }

        $patient = collect($db['patients'] ?? [])->firstWhere('id', $input['patientId'] ?? '');
        if (! $patient || ! empty($patient['archivedAt'])) {
            throw new HttpException(404, 'NOT_FOUND');
        }

        $serviceIds = $input['serviceIds'] ?? [];
        $services = collect($serviceIds)
            ->map(fn (string $id) => collect($db['services'] ?? [])->firstWhere('id', $id))
            ->filter(fn ($item) => $item && ! empty($item['active']))
            ->values();
        if ($services->isEmpty()) {
            throw new HttpException(422, 'SERVICE_REQUIRED');
        }

        $manager = in_array('manager:approve', $user['permissions'] ?? [], true);
        $override = $input['override'] ?? null;
        $occurrences = $input['occurrences'] ?? null;
        if (! is_array($occurrences) || $occurrences === []) {
            $occurrences = [[
                'startsAt' => $input['startsAt'],
                'endsAt' => $input['endsAt'],
                'dentistId' => $input['dentistId'],
            ]];
        }

        $created = [];
        $skipped = [];
        $seriesId = count($occurrences) > 1 ? $this->uid('series') : null;

        foreach ($occurrences as $occurrence) {
            if (! empty($occurrence['skip'])) {
                $skipped[] = (string) $occurrence['startsAt'];
                continue;
            }
            $dentistId = (string) ($occurrence['dentistId'] ?? $input['dentistId']);
            $startsAt = (string) $occurrence['startsAt'];
            $endsAt = (string) $occurrence['endsAt'];

            if ($this->schedule->patientOverlap($db, (string) $patient['id'], $startsAt, $endsAt)) {
                throw new HttpException(409, 'PATIENT_OVERLAP');
            }
            if ($this->schedule->slotTaken($db, $dentistId, $startsAt, $endsAt, null, (string) $user['id'])) {
                throw new HttpException(409, 'SLOT_TAKEN');
            }
            $issue = $this->schedule->covered(
                $this->schedule->issueFor($db, $startsAt, $endsAt, $dentistId),
                is_array($override) ? $override : null,
                $manager,
            );
            if ($issue) {
                throw new HttpException(422, $issue);
            }

            $needsApproval = $services->contains(fn (array $s) => ! empty($s['requiresApproval']))
                || (($input['channel'] ?? '') !== 'reception' && ! empty($patient['onlineBookingRestricted']));

            $appointment = [
                'id' => $this->uid('ap'),
                'patientId' => $patient['id'],
                'dentistId' => $dentistId,
                'startsAt' => $startsAt,
                'endsAt' => $endsAt,
                'status' => $needsApproval ? 'pending' : 'confirmed',
                'channel' => $input['channel'] ?? 'reception',
                'bookedBy' => $user['id'],
                'services' => $services->map(fn (array $item) => [
                    'serviceId' => $item['id'],
                    'durationMin' => $item['durationMin'],
                    'priceMinor' => $item['priceMinor'],
                ])->all(),
                'notes' => $input['notes'] ?? '',
                'needsReschedule' => false,
                'seriesId' => $seriesId,
                'version' => 1,
                'createdAt' => now()->toIso8601String(),
            ];
            $db['appointments'][] = $appointment;
            $db['history'][] = [
                'id' => $this->uid('hs'),
                'appointmentId' => $appointment['id'],
                'to' => $appointment['status'],
                'at' => $appointment['createdAt'],
                'by' => $user['id'],
            ];
            $created[] = $appointment;

            if ($manager && is_array($override)) {
                $rule = ($override['rule'] ?? '') === 'outside_working_hours' ? 'other' : ($override['rule'] ?? 'other');
                $this->pushAudit($db, (string) $user['id'], 'booking_override', 'appointment', $appointment['id'], (string) $patient['id'], null, ['rule' => $rule, 'reason' => $override['reason'] ?? '']);
            }
        }

        if ($key !== '') {
            $db['idempotency'][$key] = $created[0]['id'] ?? '';
        }
        $db['holds'] = collect($db['holds'] ?? [])->reject(fn (array $h) => ($h['userId'] ?? '') === $user['id'])->values()->all();

        $guardianLink = collect($db['guardians'] ?? [])->first(
            fn (array $g) => ($g['patientId'] ?? '') === $patient['id'] && ($g['status'] ?? '') === 'verified',
        );
        $recipient = $patient['userId'] ?? (is_array($guardianLink) ? ($guardianLink['guardianUserId'] ?? null) : null);
        if ($recipient && isset($created[0])) {
            $this->notify($db, (string) $recipient, $created[0]['status'] === 'pending' ? 'system' : 'appointment_confirmed', $created[0]['status'] === 'pending' ? 'bookingPending' : 'appointmentConfirmed', ['name' => $patient['fullName']], ($user['role'] ?? '') === 'patient' ? '/portal/appointments' : null, $patient['fullName']);
        }

        $this->pushAudit($db, (string) $user['id'], 'book_appointment', 'appointment', $created[0]['id'] ?? null, (string) $patient['id'], null, null);
        $this->state->save($db);

        return ['created' => $created, 'skipped' => $skipped];
    }

    /**
     * @param  array<string, mixed>  $user
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function rescheduleAppointment(array $user, string $id, array $input): array
    {
        $this->requirePermission($user, 'appointments:manage');
        $db = $this->state->get();
        $index = collect($db['appointments'] ?? [])->search(fn (array $a) => ($a['id'] ?? '') === $id);
        if ($index === false) {
            throw new HttpException(404, 'NOT_FOUND');
        }
        /** @var array<string, mixed> $appointment */
        $appointment = $db['appointments'][$index];
        if (in_array($appointment['status'] ?? '', ['cancelled', 'completed', 'no_show'], true)) {
            throw new HttpException(409, 'INVALID_STATUS_TRANSITION');
        }

        $startsAt = (string) $input['startsAt'];
        $endsAt = (string) $input['endsAt'];
        $dentistId = (string) $input['dentistId'];

        if ($this->schedule->patientOverlap($db, (string) $appointment['patientId'], $startsAt, $endsAt, $id)) {
            throw new HttpException(409, 'PATIENT_OVERLAP');
        }
        if ($this->schedule->slotTaken($db, $dentistId, $startsAt, $endsAt, $id, (string) $user['id'])) {
            throw new HttpException(409, 'SLOT_TAKEN');
        }

        $manager = in_array('manager:approve', $user['permissions'] ?? [], true);
        $issue = $this->schedule->covered(
            $this->schedule->issueFor($db, $startsAt, $endsAt, $dentistId),
            $input['override'] ?? null,
            $manager,
        );
        if ($issue) {
            throw new HttpException(422, $issue);
        }

        $cutoff = strtotime($appointment['startsAt'] ?? 'now') - ((int) ($db['settings']['cancellationCutoffHours'] ?? 24) * 3600);
        if (time() > $cutoff && ! $manager) {
            throw new HttpException(422, 'CANCELLATION_WINDOW');
        }

        $services = collect($input['serviceIds'] ?? [])
            ->map(fn (string $serviceId) => collect($db['services'] ?? [])->firstWhere('id', $serviceId))
            ->filter()
            ->values();

        $appointment['dentistId'] = $dentistId;
        $appointment['startsAt'] = $startsAt;
        $appointment['endsAt'] = $endsAt;
        $appointment['services'] = $services->map(fn (array $item) => [
            'serviceId' => $item['id'],
            'durationMin' => $item['durationMin'],
            'priceMinor' => $item['priceMinor'],
        ])->all();
        $appointment['needsReschedule'] = false;
        $appointment['version'] = (int) ($appointment['version'] ?? 1) + 1;
        $db['appointments'][$index] = $appointment;

        $db['history'][] = [
            'id' => $this->uid('hs'),
            'appointmentId' => $id,
            'from' => $appointment['status'],
            'to' => $appointment['status'],
            'at' => now()->toIso8601String(),
            'by' => $user['id'],
            'reason' => 'reschedule',
        ];
        $this->pushAudit($db, (string) $user['id'], 'reschedule', 'appointment', $id, (string) $appointment['patientId'], null, null);
        $this->state->save($db);

        return $appointment;
    }

    /**
     * @param  array<string, mixed>  $user
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function savePatient(array $user, array $input): array
    {
        $this->requirePermission($user, 'patients:write');
        $db = $this->state->get();

        if (! empty($input['id'])) {
            $index = collect($db['patients'] ?? [])->search(fn (array $p) => ($p['id'] ?? '') === $input['id']);
            if ($index === false) {
                throw new HttpException(404, 'NOT_FOUND');
            }
            /** @var array<string, mixed> $patient */
            $patient = $db['patients'][$index];
            if (isset($input['expectedVersion']) && (int) $input['expectedVersion'] !== (int) ($patient['version'] ?? 1)) {
                throw new HttpException(409, 'VERSION_CONFLICT');
            }
            $before = $patient;
            foreach (['fullName', 'altName', 'phone', 'email', 'dateOfBirth', 'gender', 'address', 'emergencyName', 'emergencyPhone', 'emergencyRelationship'] as $key) {
                if (! array_key_exists($key, $input)) {
                    continue;
                }
                $value = $input[$key];
                if (in_array($key, ['fullName', 'phone'], true) && is_string($value)) {
                    $value = trim($value);
                }
                $patient[$key] = $value;
            }
            $patient['version'] = (int) ($patient['version'] ?? 1) + 1;
            $db['patients'][$index] = $patient;
            $this->pushAudit($db, (string) $user['id'], 'update_patient', 'patient', (string) $patient['id'], (string) $patient['id'], $before, $patient);
            $this->state->save($db);

            return $patient;
        }

        $patient = [
            'id' => $this->uid('p'),
            'fileNumber' => $this->nextFileNumber($db),
            'fullName' => trim((string) $input['fullName']),
            'altName' => $input['altName'] ?? null,
            'phone' => trim((string) $input['phone']),
            'email' => $input['email'] ?? null,
            'dateOfBirth' => $input['dateOfBirth'],
            'gender' => $input['gender'],
            'address' => $input['address'] ?? null,
            'emergencyName' => $input['emergencyName'] ?? null,
            'emergencyPhone' => $input['emergencyPhone'] ?? null,
            'emergencyRelationship' => $input['emergencyRelationship'] ?? null,
            'noShowCount' => 0,
            'onlineBookingRestricted' => false,
            'registrationSource' => 'reception',
            'version' => 1,
            'createdAt' => now()->toIso8601String(),
        ];
        $db['patients'][] = $patient;

        $minorAge = (int) ($db['settings']['minorAge'] ?? 18);
        $guardianInput = $input['guardian'] ?? null;
        if (is_array($guardianInput) && Carbon::parse($patient['dateOfBirth'])->age < $minorAge) {
            $guardianUserId = $guardianInput['userId'] ?? null;
            if (! $guardianUserId && ! empty($guardianInput['email'])) {
                $guardianUserId = collect($db['users'] ?? [])->first(fn (array $u) => strtolower($u['email'] ?? '') === strtolower((string) $guardianInput['email']))['id'] ?? null;
            }
            if ($guardianUserId) {
                $db['guardians'][] = [
                    'id' => $this->uid('g'),
                    'patientId' => $patient['id'],
                    'guardianUserId' => $guardianUserId,
                    'relationship' => $guardianInput['relationship'] ?? 'parent',
                    'status' => 'pending',
                    'requestedAt' => now()->toIso8601String(),
                    'documentsSeen' => [],
                ];
            }
        }

        $this->pushAudit($db, (string) $user['id'], 'create_patient', 'patient', (string) $patient['id'], (string) $patient['id'], null, $patient);
        $this->state->save($db);

        return $patient;
    }

    /**
     * @param  array<string, mixed>  $user
     */
    public function archivePatient(array $user, string $id, string $reason, bool $restore = false): void
    {
        $this->requirePermission($user, 'patients:archive');
        if (trim($reason) === '') {
            throw new HttpException(422, 'REASON_REQUIRED');
        }
        $db = $this->state->get();
        $index = collect($db['patients'] ?? [])->search(fn (array $p) => ($p['id'] ?? '') === $id);
        if ($index === false) {
            throw new HttpException(404, 'NOT_FOUND');
        }
        $db['patients'][$index]['archivedAt'] = $restore ? null : now()->toIso8601String();
        $db['patients'][$index]['archiveReason'] = $restore ? null : trim($reason);
        $db['patients'][$index]['version'] = (int) ($db['patients'][$index]['version'] ?? 1) + 1;
        $this->pushAudit($db, (string) $user['id'], $restore ? 'unarchive_patient' : 'archive_patient', 'patient', $id, $id, null, ['reason' => $reason]);
        $this->state->save($db);
    }

    /**
     * @param  array<string, mixed>  $user
     * @param  array<string, mixed>  $input
     */
    public function addWaiting(array $user, array $input): array
    {
        $this->requirePermission($user, 'waitlist:manage');
        $db = $this->state->get();
        $row = [
            'id' => $this->uid('w'),
            'patientId' => $input['patientId'],
            'serviceId' => $input['serviceId'],
            'dentistId' => $input['dentistId'] ?? null,
            'dateFrom' => $input['dateFrom'],
            'dateTo' => $input['dateTo'],
            'timeFrom' => $input['timeFrom'],
            'timeTo' => $input['timeTo'],
            'status' => 'waiting',
            'joinedAt' => now()->toIso8601String(),
        ];
        $db['waiting'][] = $row;
        $this->pushAudit($db, (string) $user['id'], 'waiting_add', 'waiting_list', $row['id'], (string) $input['patientId'], null, null);
        $this->state->save($db);

        return $row;
    }

    /**
     * @param  array<string, mixed>  $user
     */
    public function cancelWaiting(array $user, string $id): void
    {
        $this->requirePermission($user, 'waitlist:manage');
        $db = $this->state->get();
        $index = collect($db['waiting'] ?? [])->search(fn (array $w) => ($w['id'] ?? '') === $id);
        if ($index === false) {
            throw new HttpException(404, 'NOT_FOUND');
        }
        $db['waiting'][$index]['status'] = 'cancelled';
        $this->pushAudit($db, (string) $user['id'], 'waiting_remove', 'waiting_list', $id, (string) $db['waiting'][$index]['patientId'], null, null);
        $this->state->save($db);
    }

    /**
     * @param  array<string, mixed>  $user
     */
    public function decideClaim(array $user, string $id, bool $approve, string $note): void
    {
        $this->requirePermission($user, 'patients:write');
        $db = $this->state->get();
        $index = collect($db['claims'] ?? [])->search(fn (array $c) => ($c['id'] ?? '') === $id);
        if ($index === false || ($db['claims'][$index]['status'] ?? '') !== 'pending') {
            throw new HttpException(404, 'NOT_FOUND');
        }
        if (! $approve && strlen(trim($note)) < 3) {
            throw new HttpException(422, 'REASON_REQUIRED');
        }
        /** @var array<string, mixed> $claim */
        $claim = $db['claims'][$index];
        $claim['status'] = $approve ? 'approved' : 'rejected';
        $claim['note'] = $note;
        $claim['reason'] = $approve ? null : $note;
        $db['claims'][$index] = $claim;

        if ($approve) {
            foreach ($db['patients'] as &$patient) {
                if (($patient['id'] ?? '') === ($claim['patientId'] ?? '')) {
                    $patient['userId'] = $claim['userId'];
                    break;
                }
            }
            unset($patient);
            foreach ($db['users'] as &$account) {
                if (($account['id'] ?? '') === ($claim['userId'] ?? '')) {
                    $account['patientId'] = $claim['patientId'];
                    break;
                }
            }
            unset($account);
            $this->notify($db, (string) $claim['userId'], 'system', 'claimApproved', ['name' => $claim['fullName'] ?? ''], '/portal/profile');
        } else {
            $this->notify($db, (string) $claim['userId'], 'system', 'claimRejected', ['name' => $claim['fullName'] ?? ''], '/portal/profile');
        }

        $this->pushAudit($db, (string) $user['id'], $approve ? 'approve_claim' : 'reject_claim', 'claim', $id, (string) $claim['patientId'], null, ['note' => $note]);
        $this->state->save($db);
    }

    /**
     * @param  array<string, mixed>  $user
     */
    public function updateAppointmentNotes(array $user, string $id, string $notes): void
    {
        if (in_array($user['role'] ?? '', ['accountant', 'patient'], true)) {
            throw new HttpException(403, 'FORBIDDEN');
        }
        $db = $this->state->get();
        $index = collect($db['appointments'] ?? [])->search(fn (array $a) => ($a['id'] ?? '') === $id);
        if ($index === false) {
            throw new HttpException(404, 'NOT_FOUND');
        }
        $db['appointments'][$index]['notes'] = $notes;
        $this->state->save($db);
    }

    /**
     * @param  array<string, mixed>  $user
     */
    public function resetPatientNoShow(array $user, string $id, string $reason): void
    {
        if (! in_array('manager:approve', $user['permissions'] ?? [], true)) {
            throw new HttpException(403, 'FORBIDDEN');
        }
        if (strlen(trim($reason)) < 3) {
            throw new HttpException(422, 'REASON_REQUIRED');
        }
        $db = $this->state->get();
        $index = collect($db['patients'] ?? [])->search(fn (array $p) => ($p['id'] ?? '') === $id);
        if ($index === false) {
            throw new HttpException(404, 'NOT_FOUND');
        }
        $db['patients'][$index]['noShowCount'] = 0;
        $db['patients'][$index]['onlineBookingRestricted'] = false;
        $db['patients'][$index]['version'] = (int) ($db['patients'][$index]['version'] ?? 1) + 1;
        $this->pushAudit($db, (string) $user['id'], 'reset_no_show', 'patient', $id, $id, null, ['reason' => $reason]);
        $this->state->save($db);
    }

    /**
     * @param  array<string, mixed>  $user
     * @param  array<string, mixed>  $patch
     * @return array<string, mixed>
     */
    public function saveSettings(array $user, array $patch, int $expectedVersion): array
    {
        $this->requirePermission($user, 'settings:manage');
        $db = $this->state->get();
        $settings = &$db['settings'];
        if ((int) ($settings['version'] ?? 1) !== $expectedVersion) {
            throw new HttpException(409, 'VERSION_CONFLICT');
        }
        foreach ($patch as $key => $value) {
            if ($key === 'version') {
                continue;
            }
            $settings[$key] = $value;
        }
        $settings['version'] = $expectedVersion + 1;
        $this->pushAudit($db, (string) $user['id'], 'update_settings', 'settings', null, null, null, $patch);
        $this->state->save($db);

        return $settings;
    }

    /**
     * @param  array<string, mixed>  $user
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function saveStaff(array $user, array $input): array
    {
        $this->requirePermission($user, 'staff:manage');
        $db = $this->state->get();
        if (! empty($input['id'])) {
            $index = collect($db['staff'] ?? [])->search(fn (array $s) => ($s['id'] ?? '') === $input['id']);
            if ($index === false) {
                throw new HttpException(404, 'NOT_FOUND');
            }
            /** @var array<string, mixed> $row */
            $row = $db['staff'][$index];
            if (isset($input['expectedVersion']) && (int) $input['expectedVersion'] !== (int) ($row['version'] ?? 1)) {
                throw new HttpException(409, 'VERSION_CONFLICT');
            }
            foreach (['fullName', 'altName', 'jobTitle', 'phone', 'hireDate', 'isDentist', 'userId', 'licenseNumber', 'specializationIds', 'acceptsOnline', 'status'] as $key) {
                if (array_key_exists($key, $input)) {
                    $row[$key] = $input[$key];
                }
            }
            $row['version'] = (int) ($row['version'] ?? 1) + 1;
            $db['staff'][$index] = $row;
            $this->pushAudit($db, (string) $user['id'], 'update_staff', 'staff', (string) $row['id'], null, null, null);
            $this->state->save($db);

            return $row;
        }

        $tz = $db['settings']['timeZone'] ?? 'Asia/Damascus';
        $row = [
            'id' => $this->uid('st'),
            'fullName' => $input['fullName'],
            'jobTitle' => $input['jobTitle'] ?? '',
            'phone' => $input['phone'] ?? '',
            'hireDate' => $input['hireDate'] ?? Carbon::now($tz)->format('Y-m-d'),
            'status' => 'active',
            'isDentist' => ! empty($input['isDentist']),
            'userId' => $input['userId'] ?? null,
            'licenseNumber' => $input['licenseNumber'] ?? null,
            'specializationIds' => $input['specializationIds'] ?? [],
            'acceptsOnline' => ! empty($input['acceptsOnline']),
            'version' => 1,
            'altName' => $input['altName'] ?? null,
        ];
        $db['staff'][] = $row;
        $db['scheduleVersion'][$row['id']] = 1;
        $this->pushAudit($db, (string) $user['id'], 'create_staff', 'staff', $row['id'], null, null, null);
        $this->state->save($db);

        return $row;
    }

    /**
     * @param  array<string, mixed>  $user
     * @return array<int, array<string, mixed>>
     */
    public function toggleStaffStatus(array $user, string $id, string $reason): array
    {
        $this->requirePermission($user, 'staff:manage');
        if (strlen(trim($reason)) < 3) {
            throw new HttpException(422, 'REASON_REQUIRED');
        }
        $db = $this->state->get();
        $index = collect($db['staff'] ?? [])->search(fn (array $s) => ($s['id'] ?? '') === $id);
        if ($index === false) {
            throw new HttpException(404, 'NOT_FOUND');
        }
        $db['staff'][$index]['status'] = ($db['staff'][$index]['status'] ?? '') === 'active' ? 'inactive' : 'active';
        $this->pushAudit($db, (string) $user['id'], 'deactivate_staff', 'staff', $id, null, null, ['reason' => $reason, 'status' => $db['staff'][$index]['status']]);
        $this->state->save($db);

        return collect($db['appointments'] ?? [])
            ->filter(fn (array $a) => ($a['dentistId'] ?? '') === $id
                && strtotime($a['startsAt'] ?? 'now') > time()
                && ! in_array($a['status'] ?? '', ['cancelled', 'completed', 'no_show'], true))
            ->values()
            ->all();
    }

    /**
     * @param  array<string, mixed>  $user
     * @param  array<int, array<string, mixed>>  $rows
     * @return array{affected: array<int, array<string, mixed>>, version: int}
     */
    public function saveDentistSchedule(array $user, string $dentistId, array $rows, int $expectedVersion, string $fromDate): array
    {
        $this->requirePermission($user, 'schedules:manage');
        $db = $this->state->get();
        if ((int) ($db['scheduleVersion'][$dentistId] ?? 1) !== $expectedVersion) {
            throw new HttpException(409, 'VERSION_CONFLICT');
        }
        foreach ($rows as $row) {
            if ($this->minutesOf((string) ($row['endTime'] ?? '00:00')) <= $this->minutesOf((string) ($row['startTime'] ?? '00:00'))) {
                throw new HttpException(422, 'OVERLAPPING_RANGES');
            }
        }
        $db['schedules'] = collect($db['schedules'] ?? [])
            ->reject(fn (array $item) => ($item['dentistId'] ?? '') === $dentistId)
            ->merge(collect($rows)->map(fn (array $row) => [...$row, 'dentistId' => $dentistId]))
            ->values()
            ->all();
        $db['scheduleVersion'][$dentistId] = $expectedVersion + 1;
        $affected = $this->futureOutside($db, $dentistId, $fromDate);
        $this->pushAudit($db, (string) $user['id'], 'save_schedule', 'schedule', $dentistId, null, null, null);
        $this->state->save($db);

        return ['affected' => $affected, 'version' => $db['scheduleVersion'][$dentistId]];
    }

    /**
     * @param  array<string, mixed>  $user
     * @param  array<string, mixed>  $input
     * @return array{row: array<string, mixed>, affected: array<int, array<string, mixed>>}
     */
    public function addScheduleException(array $user, array $input): array
    {
        $this->requirePermission($user, 'schedules:manage');
        $db = $this->state->get();
        $row = ['id' => $this->uid('ex'), ...$input];
        $db['exceptions'][] = $row;
        $affected = collect($db['appointments'] ?? [])
            ->filter(fn (array $a) => ($a['dentistId'] ?? '') === ($input['dentistId'] ?? '')
                && $this->schedule->overlaps($a['startsAt'] ?? '', $a['endsAt'] ?? '', $input['startsAt'] ?? '', $input['endsAt'] ?? '')
                && ! in_array($a['status'] ?? '', ['cancelled', 'completed', 'no_show'], true))
            ->values()
            ->all();
        $this->pushAudit($db, (string) $user['id'], 'add_time_off', 'schedule_exception', $row['id'], null, null, null);
        $this->state->save($db);

        return ['row' => $row, 'affected' => $affected];
    }

    /**
     * @param  array<string, mixed>  $user
     */
    public function deleteScheduleException(array $user, string $id): void
    {
        $this->requirePermission($user, 'schedules:manage');
        $db = $this->state->get();
        $db['exceptions'] = collect($db['exceptions'] ?? [])->reject(fn (array $e) => ($e['id'] ?? '') === $id)->values()->all();
        $this->state->save($db);
    }

    /**
     * @param  array<string, mixed>  $user
     * @return array<string, mixed>
     */
    public function verifyGuardian(array $user, string $id, array $documentsSeen, string $notes): string
    {
        $this->requirePermission($user, 'guardians:verify');
        $db = $this->state->get();
        $index = collect($db['guardians'] ?? [])->search(fn (array $g) => ($g['id'] ?? '') === $id);
        if ($index === false) {
            throw new HttpException(404, 'NOT_FOUND');
        }
        if (count($documentsSeen) < count($db['settings']['documents'] ?? [])) {
            throw new HttpException(422, 'DOCUMENTS_REQUIRED');
        }
        $child = collect($db['patients'] ?? [])->firstWhere('id', $db['guardians'][$index]['patientId'] ?? '');
        if (! $child) {
            throw new HttpException(404, 'NOT_FOUND');
        }
        $db['guardians'][$index]['status'] = 'verified';
        $db['guardians'][$index]['documentsSeen'] = $documentsSeen;
        $db['guardians'][$index]['notes'] = $notes;
        $db['guardians'][$index]['verifiedBy'] = $user['id'];
        $expires = $this->eighteenthBirthday((string) $child['dateOfBirth']);
        $db['guardians'][$index]['expiresOn'] = $expires;
        foreach ($db['users'] as &$account) {
            if (($account['id'] ?? '') === ($db['guardians'][$index]['guardianUserId'] ?? '')) {
                $extra = $account['extraPermissions'] ?? [];
                if (! in_array('portal:guardian', $extra, true)) {
                    $extra[] = 'portal:guardian';
                }
                $account['extraPermissions'] = $extra;
                break;
            }
        }
        unset($account);
        $this->notify($db, (string) $db['guardians'][$index]['guardianUserId'], 'guardian_link', 'guardianVerified', ['child' => $child['fullName']], '/portal/children', $child['fullName']);
        $this->pushAudit($db, (string) $user['id'], 'verify_guardian', 'guardian_link', $id, (string) $child['id'], null, null);
        $this->state->save($db);

        return $expires;
    }

    /**
     * @param  array<string, mixed>  $user
     */
    public function actGuardian(array $user, string $id, string $action, string $reason): void
    {
        $this->requirePermission($user, 'guardians:manage');
        $db = $this->state->get();
        $index = collect($db['guardians'] ?? [])->search(fn (array $g) => ($g['id'] ?? '') === $id);
        if ($index === false) {
            throw new HttpException(404, 'NOT_FOUND');
        }
        if ($action !== 'unrestrict' && strlen(trim($reason)) < 3) {
            throw new HttpException(422, 'REASON_REQUIRED');
        }
        $db['guardians'][$index]['status'] = match ($action) {
            'reject', 'revoke' => 'revoked',
            'restrict' => 'restricted',
            'unrestrict' => 'verified',
            default => 'revoked',
        };
        $db['guardians'][$index]['notes'] = $reason;
        $child = collect($db['patients'] ?? [])->firstWhere('id', $db['guardians'][$index]['patientId'] ?? '');
        $this->notify($db, (string) $db['guardians'][$index]['guardianUserId'], 'guardian_link', 'guardianUpdated', ['child' => $child['fullName'] ?? ''], '/portal/children', $child['fullName'] ?? null);
        $this->pushAudit($db, (string) $user['id'], $action.'_guardian', 'guardian_link', $id, (string) ($db['guardians'][$index]['patientId'] ?? ''), null, ['reason' => $reason]);
        $this->state->save($db);
    }

    /**
     * @param  array<string, mixed>  $user
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function addGuardian(array $user, array $input): array
    {
        $this->requirePermission($user, 'guardians:manage');
        $db = $this->state->get();
        $userId = $input['userId'] ?? null;
        if (! $userId && ! empty($input['email'])) {
            $userId = collect($db['users'] ?? [])->first(fn (array $u) => strtolower($u['email'] ?? '') === strtolower((string) $input['email']))['id'] ?? null;
        }
        if (! $userId && ! empty($input['fullName']) && ! empty($input['email'])) {
            $userId = $this->uid('u');
            $db['users'][] = [
                'id' => $userId,
                'email' => $input['email'],
                'password' => $this->uid('tmp'),
                'fullName' => $input['fullName'],
                'phone' => $input['phone'] ?? '',
                'role' => 'patient',
                'status' => 'pending_verification',
                'language' => 'ar',
                'failedLoginCount' => 0,
                'extraPermissions' => [],
                'version' => 1,
            ];
            $db['tokens'][] = [
                'id' => $this->uid('tk'),
                'userId' => $userId,
                'kind' => 'invite',
                'token' => $this->uid('invite'),
                'expiresAt' => now()->addDays(7)->toIso8601String(),
            ];
        }
        if (! $userId) {
            throw new HttpException(422, 'GUARDIAN_REQUIRED');
        }
        $child = collect($db['patients'] ?? [])->firstWhere('id', $input['patientId'] ?? '');
        if (! $child) {
            throw new HttpException(404, 'NOT_FOUND');
        }
        $canVerify = in_array('guardians:verify', $user['permissions'] ?? [], true)
            && ! empty($input['verified'])
            && count($input['documentsSeen'] ?? []) >= count($db['settings']['documents'] ?? []);
        $link = [
            'id' => $this->uid('g'),
            'patientId' => $input['patientId'],
            'guardianUserId' => $userId,
            'relationship' => $input['relationship'] ?? 'parent',
            'status' => $canVerify ? 'verified' : 'pending',
            'requestedAt' => now()->toIso8601String(),
            'documentsSeen' => $input['documentsSeen'] ?? [],
            'verifiedBy' => $canVerify ? $user['id'] : null,
            'expiresOn' => $canVerify ? $this->eighteenthBirthday((string) $child['dateOfBirth']) : null,
        ];
        $db['guardians'][] = $link;
        $this->pushAudit($db, (string) $user['id'], 'add_guardian', 'guardian_link', $link['id'], (string) $input['patientId'], null, null);
        $this->state->save($db);

        return $link;
    }

    /**
     * @param  array<string, mixed>  $user
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function createHold(array $user, array $input): array
    {
        $db = $this->state->get();
        $db['holds'] = collect($db['holds'] ?? [])
            ->reject(fn (array $h) => ($h['userId'] ?? '') === $user['id'] || strtotime($h['expiresAt'] ?? 'now') <= time())
            ->values()
            ->all();
        if ($this->schedule->slotTaken($db, (string) $input['dentistId'], (string) $input['startsAt'], (string) $input['endsAt'], null, (string) $user['id'])) {
            throw new HttpException(409, 'SLOT_TAKEN');
        }
        $hold = [
            'id' => $this->uid('h'),
            'userId' => $user['id'],
            'dentistId' => $input['dentistId'],
            'startsAt' => $input['startsAt'],
            'endsAt' => $input['endsAt'],
            'expiresAt' => now()->addMinutes((int) ($db['settings']['holdMinutes'] ?? 5))->toIso8601String(),
        ];
        $db['holds'][] = $hold;
        $this->state->save($db);

        return $hold;
    }

    /**
     * @param  array<string, mixed>  $user
     */
    private function assertPortalBook(array $user, string $patientId): void
    {
        if (($user['role'] ?? '') === 'patient') {
            if (($user['patientId'] ?? '') === $patientId) {
                return;
            }
            $db = $this->state->get();
            $linked = collect($db['guardians'] ?? [])->contains(
                fn (array $g) => ($g['guardianUserId'] ?? '') === $user['id']
                    && ($g['patientId'] ?? '') === $patientId
                    && ($g['status'] ?? '') === 'verified',
            );
            if ($linked) {
                return;
            }
        }
        throw new HttpException(403, 'FORBIDDEN');
    }

    /**
     * @param  array<string, mixed>  $db
     */
    private function nextFileNumber(array &$db): string
    {
        $seq = (int) ($db['fileSeq'] ?? 1);
        $value = 'DC-'.str_pad((string) $seq, 6, '0', STR_PAD_LEFT);
        $db['fileSeq'] = $seq + 1;

        return $value;
    }

    private function uid(string $prefix): string
    {
        return $prefix.'-'.Str::lower(Str::random(8));
    }

    private function minutesOf(string $time): int
    {
        [$h, $m] = array_map('intval', explode(':', $time) + [0, 0]);

        return ($h * 60) + $m;
    }

    private function eighteenthBirthday(string $dateOfBirth): string
    {
        [$year, $month, $day] = explode('-', $dateOfBirth) + ['2000', '01', '01'];

        return ((int) $year + 18).'-'.$month.'-'.$day;
    }

    /**
     * @param  array<string, mixed>  $db
     * @return array<int, array<string, mixed>>
     */
    private function futureOutside(array $db, string $dentistId, string $fromDate): array
    {
        $tz = $db['settings']['timeZone'] ?? 'Asia/Damascus';
        $from = Carbon::parse($fromDate.' 00:00', $tz)->toIso8601String();

        return collect($db['appointments'] ?? [])
            ->filter(fn (array $item) => ($item['dentistId'] ?? '') === $dentistId
                && ($item['startsAt'] ?? '') >= $from
                && ! in_array($item['status'] ?? '', ['cancelled', 'completed', 'no_show'], true)
                && $this->schedule->issueFor($db, $item['startsAt'] ?? '', $item['endsAt'] ?? '', $dentistId) === 'OUTSIDE_WORKING_HOURS')
            ->values()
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

    /**
     * @param  array<string, mixed>  $db
     * @param  array<string, string>  $params
     */
    private function notify(array &$db, string $userId, string $kind, string $titleKey, array $params, ?string $link = null, ?string $childName = null): void
    {
        $id = $this->uid('n');
        $db['notifications'] = array_merge([[
            'id' => $id,
            'userId' => $userId,
            'kind' => $kind,
            'titleKey' => $titleKey,
            'bodyKey' => $titleKey.'Body',
            'params' => $params,
            'link' => $link,
            'isRead' => false,
            'createdAt' => now()->toIso8601String(),
            'childName' => $childName,
        ]], $db['notifications'] ?? []);

        $email = collect($db['users'] ?? [])->firstWhere('id', $userId)['email'] ?? null;
        if ($email) {
            $db['deliveries'] = array_merge([[
                'id' => $this->uid('d'),
                'notificationId' => $id,
                'recipient' => $email,
                'kind' => $kind,
                'status' => 'queued',
                'attempts' => 0,
                'at' => now()->toIso8601String(),
            ]], $db['deliveries'] ?? []);
        }
    }
}