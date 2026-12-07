<?php

namespace App\Services;

use Carbon\Carbon;

class DashboardService
{
    /**
     * @param  array<string, mixed>  $user
     * @param  array<string, mixed>  $db
     * @return array<string, mixed>
     */
    public function build(array $user, array $db): array
    {
        $tz = $db['settings']['timeZone'] ?? 'Asia/Damascus';
        $today = Carbon::now($tz)->format('Y-m-d');
        $from = Carbon::parse("$today 00:00", $tz)->utc()->toIso8601String();
        $to = Carbon::parse("$today 00:00", $tz)->addDay()->utc()->toIso8601String();
        $week = Carbon::parse("$today 00:00", $tz)->addDays(7)->utc()->toIso8601String();
        $warning = Carbon::parse("$today 00:00", $tz)->addDays((int) ($db['settings']['expiryWarningDays'] ?? 30))->format('Y-m-d');

        $mine = function (array $item) use ($user, $db, $today): bool {
            $role = $user['role'];
            if ($role === 'dentist') {
                return ($item['dentistId'] ?? '') === ($user['staffId'] ?? '');
            }
            if ($role === 'assistant') {
                $dentists = collect($db['assistants'] ?? [])
                    ->filter(fn (array $row) => ($row['assistantStaffId'] ?? '') === ($user['staffId'] ?? '')
                        && (empty($row['validTo']) || $row['validTo'] >= $today))
                    ->pluck('dentistId')
                    ->all();

                return in_array($item['dentistId'] ?? '', $dentists, true);
            }

            return true;
        };

        $appointments = $db['appointments'] ?? [];
        $todayItems = collect($appointments)
            ->filter(fn (array $item) => $mine($item)
                && ($item['startsAt'] ?? '') >= $from
                && ($item['startsAt'] ?? '') < $to
                && ($item['status'] ?? '') !== 'cancelled')
            ->values()
            ->all();

        return [
            'today' => $todayItems,
            'upcoming' => collect($appointments)->filter(fn (array $item) => $mine($item)
                && ($item['startsAt'] ?? '') >= $to
                && ($item['startsAt'] ?? '') < $week
                && ! in_array($item['status'] ?? '', ['cancelled', 'no_show'], true))->count(),
            'pending' => collect($appointments)->where('status', 'pending')->count(),
            'patients' => collect($db['patients'] ?? [])->filter(fn (array $p) => empty($p['archivedAt']))->count(),
            'conflicts' => collect($appointments)->filter(fn (array $item) => ! empty($item['needsReschedule'])
                && ! in_array($item['status'] ?? '', ['cancelled', 'completed'], true))->count(),
            'claims' => collect($db['claims'] ?? [])->where('status', 'pending')->count(),
            'guardians' => collect($db['guardians'] ?? [])->where('status', 'pending')->count(),
            'expiring' => collect($db['guardians'] ?? [])->filter(fn (array $item) => ($item['status'] ?? '') === 'verified'
                && ! empty($item['expiresOn'])
                && $item['expiresOn'] <= $warning)->count(),
            'failedMail' => collect($db['deliveries'] ?? [])->where('status', 'failed')->count(),
            'waiting' => collect($db['waiting'] ?? [])->filter(fn (array $item) => in_array($item['status'] ?? '', ['waiting', 'notified'], true))->count(),
        ];
    }
}