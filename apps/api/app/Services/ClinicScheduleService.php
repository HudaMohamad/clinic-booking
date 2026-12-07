<?php

namespace App\Services;

use Carbon\Carbon;

class ClinicScheduleService
{
    /**
     * @param  array<string, mixed>  $db
     * @return array<int, array{start: int, end: int}>
     */
    public function workingBlocks(array $db, string $dentistId, string $date): array
    {
        $tz = $db['settings']['timeZone'] ?? 'Asia/Damascus';
        $weekday = Carbon::parse($date.' 12:00', $tz)->dayOfWeek;
        $blocks = collect($db['schedules'] ?? [])
            ->filter(fn (array $row) => ($row['dentistId'] ?? '') === $dentistId && (int) ($row['weekday'] ?? -1) === $weekday && ($row['kind'] ?? '') === 'work')
            ->map(fn (array $row) => ['start' => $this->minutesOf($row['startTime'] ?? '00:00'), 'end' => $this->minutesOf($row['endTime'] ?? '00:00')])
            ->values()
            ->all();

        foreach (collect($db['schedules'] ?? [])->filter(fn (array $row) => ($row['dentistId'] ?? '') === $dentistId && (int) ($row['weekday'] ?? -1) === $weekday && ($row['kind'] ?? '') === 'break') as $row) {
            $blocks = $this->subtract($blocks, $this->minutesOf($row['startTime'] ?? '00:00'), $this->minutesOf($row['endTime'] ?? '00:00'));
        }

        $dayStart = Carbon::parse($date.' 00:00', $tz)->getTimestamp();
        $dayEnd = Carbon::parse($date, $tz)->addDay()->startOfDay()->getTimestamp();

        foreach ($db['exceptions'] ?? [] as $item) {
            if (($item['dentistId'] ?? '') !== $dentistId) {
                continue;
            }
            $starts = strtotime($item['startsAt'] ?? 'now');
            $ends = strtotime($item['endsAt'] ?? 'now');
            if ($ends <= $dayStart || $starts >= $dayEnd) {
                continue;
            }
            if (in_array($item['kind'] ?? '', ['day_off', 'vacation'], true)) {
                return [];
            }
            if (in_array($item['kind'] ?? '', ['partial_absence', 'extra_hours'], true)) {
                $from = $this->minutesOf(Carbon::createFromTimestamp(max($starts, $dayStart), $tz)->format('H:i'));
                $to = $this->minutesOf(Carbon::createFromTimestamp(min($ends, $dayEnd - 60), $tz)->format('H:i'));
                $blocks = ($item['kind'] ?? '') === 'extra_hours'
                    ? [...$blocks, ['start' => $from, 'end' => $to]]
                    : $this->subtract($blocks, $from, $to);
            }
        }

        return collect($blocks)
            ->filter(fn (array $block) => $block['end'] > $block['start'])
            ->sortBy('start')
            ->values()
            ->all();
    }

    /**
     * @param  array<string, mixed>  $db
     */
    public function slotTaken(array $db, string $dentistId, string $startsAt, string $endsAt, ?string $ignoreId = null, ?string $ignoreHoldUser = null): bool
    {
        $appointment = collect($db['appointments'] ?? [])->contains(function (array $item) use ($dentistId, $startsAt, $endsAt, $ignoreId) {
            if (($item['id'] ?? '') === $ignoreId || ($item['dentistId'] ?? '') !== $dentistId) {
                return false;
            }
            if (in_array($item['status'] ?? '', ['cancelled', 'no_show'], true)) {
                return false;
            }

            return $this->overlaps($startsAt, $endsAt, $item['startsAt'] ?? '', $item['endsAt'] ?? '');
        });

        $hold = collect($db['holds'] ?? [])->contains(function (array $item) use ($dentistId, $startsAt, $endsAt, $ignoreHoldUser) {
            if (($item['userId'] ?? '') === $ignoreHoldUser || ($item['dentistId'] ?? '') !== $dentistId) {
                return false;
            }
            if (strtotime($item['expiresAt'] ?? 'now') <= time()) {
                return false;
            }

            return $this->overlaps($startsAt, $endsAt, $item['startsAt'] ?? '', $item['endsAt'] ?? '');
        });

        return $appointment || $hold;
    }

    /**
     * @param  array<string, mixed>  $db
     */
    public function patientOverlap(array $db, string $patientId, string $startsAt, string $endsAt, ?string $ignoreId = null): bool
    {
        return collect($db['appointments'] ?? [])->contains(function (array $item) use ($patientId, $startsAt, $endsAt, $ignoreId) {
            if (($item['id'] ?? '') === $ignoreId || ($item['patientId'] ?? '') !== $patientId) {
                return false;
            }
            if (in_array($item['status'] ?? '', ['cancelled', 'no_show'], true)) {
                return false;
            }

            return $this->overlaps($startsAt, $endsAt, $item['startsAt'] ?? '', $item['endsAt'] ?? '');
        });
    }

    /**
     * @param  array<string, mixed>  $db
     */
    public function issueFor(array $db, string $startsAt, string $endsAt, string $dentistId): ?string
    {
        $tz = $db['settings']['timeZone'] ?? 'Asia/Damascus';
        $start = Carbon::parse($startsAt)->timezone($tz);
        $date = $start->format('Y-m-d');
        $startMin = $this->minutesOf($start->format('H:i'));
        $durationMin = (strtotime($endsAt) - strtotime($startsAt)) / 60;
        $endMin = $startMin + $durationMin;

        $fits = collect($this->workingBlocks($db, $dentistId, $date))->contains(
            fn (array $block) => $startMin >= $block['start'] && $endMin <= $block['end'],
        );
        if (! $fits) {
            return 'OUTSIDE_WORKING_HOURS';
        }

        $notice = time() + ((int) ($db['settings']['minNoticeHours'] ?? 2) * 3600);
        if (strtotime($startsAt) < $notice) {
            return 'MIN_NOTICE';
        }

        $horizon = time() + ((int) ($db['settings']['horizonDays'] ?? 60) * 86400);
        if (strtotime($startsAt) > $horizon) {
            return 'BOOKING_HORIZON';
        }

        return null;
    }

    public function covered(?string $issue, ?array $override, bool $manager): ?string
    {
        if (! $issue) {
            return null;
        }
        if (! $manager || ! $override || strlen(trim((string) ($override['reason'] ?? ''))) < 10) {
            return $issue;
        }
        $map = ['OUTSIDE_WORKING_HOURS' => 'other', 'MIN_NOTICE' => 'min_notice', 'BOOKING_HORIZON' => 'booking_horizon'];

        return ($map[$issue] ?? null) === ($override['rule'] ?? null) ? null : $issue;
    }

    public function overlaps(string $startA, string $endA, string $startB, string $endB): bool
    {
        return strtotime($startA) < strtotime($endB) && strtotime($startB) < strtotime($endA);
    }

    /**
     * @param  array<string, mixed>  $db
     * @return array<int, array{dentistId: string, start: string, end: string}>
     */
    public function listSlots(array $db, string $date, int $durationMin, ?string $dentistId = null, ?string $ignoreId = null): array
    {
        $tz = $db['settings']['timeZone'] ?? 'Asia/Damascus';
        $dentists = $dentistId
            ? [$dentistId]
            : collect($db['staff'] ?? [])
                ->filter(fn (array $s) => ! empty($s['isDentist']) && ($s['status'] ?? '') === 'active')
                ->pluck('id')
                ->all();

        $slots = [];
        foreach ($dentists as $id) {
            foreach ($this->workingBlocks($db, (string) $id, $date) as $block) {
                for ($minute = $block['start']; $minute + $durationMin <= $block['end']; $minute += 15) {
                    $h = intdiv($minute, 60);
                    $m = $minute % 60;
                    $time = sprintf('%02d:%02d', $h, $m);
                    $start = Carbon::parse($date.' '.$time, $tz)->toIso8601String();
                    $end = Carbon::parse($start)->addMinutes($durationMin)->toIso8601String();
                    if ($this->slotTaken($db, (string) $id, $start, $end, $ignoreId)) {
                        continue;
                    }
                    if ($this->issueFor($db, $start, $end, (string) $id)) {
                        continue;
                    }
                    $slots[] = ['dentistId' => (string) $id, 'start' => $start, 'end' => $end];
                }
            }
        }

        return $slots;
    }

    private function minutesOf(string $time): int
    {
        [$h, $m] = array_map('intval', explode(':', $time) + [0, 0]);

        return ($h * 60) + $m;
    }

    /**
     * @param  array<int, array{start: int, end: int}>  $blocks
     * @return array<int, array{start: int, end: int}>
     */
    private function subtract(array $blocks, int $start, int $end): array
    {
        $next = [];
        foreach ($blocks as $block) {
            if ($end <= $block['start'] || $start >= $block['end']) {
                $next[] = $block;
            } else {
                if ($start > $block['start']) {
                    $next[] = ['start' => $block['start'], 'end' => $start];
                }
                if ($end < $block['end']) {
                    $next[] = ['start' => $end, 'end' => $block['end']];
                }
            }
        }

        return $next;
    }
}