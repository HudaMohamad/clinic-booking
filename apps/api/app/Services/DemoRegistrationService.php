<?php

namespace App\Services;

use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;

class DemoRegistrationService
{
    public function __construct(private readonly ClinicStateService $state) {}

    /**
     * @param  array<string, mixed>  $input
     */
    public function register(array $input): array
    {
        $db = $this->state->get();
        $tz = $db['settings']['timeZone'] ?? 'Asia/Damascus';
        $minorAge = (int) ($db['settings']['minorAge'] ?? 18);

        if ($this->isMinor($input['dateOfBirth'], $minorAge)) {
            throw new HttpException(422, 'UNDER_AGE');
        }
        if (empty($input['terms']) || empty($input['privacy'])) {
            throw new HttpException(422, 'CONSENT_REQUIRED');
        }
        if (strlen(trim($input['password'])) < 8) {
            throw new HttpException(422, 'WEAK_PASSWORD');
        }

        $email = Str::lower(trim($input['email']));
        if (collect($db['users'] ?? [])->contains(fn (array $u) => Str::lower($u['email'] ?? '') === $email)) {
            throw new HttpException(409, 'EMAIL_EXISTS');
        }

        $userId = 'u-'.Str::random(8);
        $patientId = 'p-'.Str::random(8);
        $fileNumber = $this->nextFileNumber($db);

        $db['users'][] = [
            'id' => $userId,
            'email' => trim($input['email']),
            'password' => $input['password'],
            'fullName' => trim($input['fullName']),
            'phone' => trim($input['phone']),
            'role' => 'patient',
            'status' => 'active',
            'language' => $input['language'] ?? 'ar',
            'failedLoginCount' => 0,
            'extraPermissions' => [],
            'patientId' => $patientId,
            'version' => 1,
        ];

        $db['patients'][] = [
            'id' => $patientId,
            'fileNumber' => $fileNumber,
            'userId' => $userId,
            'fullName' => trim($input['fullName']),
            'phone' => trim($input['phone']),
            'email' => trim($input['email']),
            'dateOfBirth' => $input['dateOfBirth'],
            'gender' => $input['gender'],
            'noShowCount' => 0,
            'onlineBookingRestricted' => false,
            'registrationSource' => 'self',
            'version' => 1,
            'createdAt' => now()->toIso8601String(),
        ];

        $now = now()->toIso8601String();
        $db['consents'][] = ['id' => 'cs-'.Str::random(8), 'userId' => $userId, 'kind' => 'terms', 'version' => '1.0', 'at' => $now];
        $db['consents'][] = ['id' => 'cs-'.Str::random(8), 'userId' => $userId, 'kind' => 'privacy', 'version' => '1.0', 'at' => $now];
        $db['tokens'][] = [
            'id' => 'tk-'.Str::random(8),
            'userId' => $userId,
            'kind' => 'email_verify',
            'token' => 'verify-'.Str::random(8),
            'expiresAt' => now()->addHours(48)->toIso8601String(),
        ];

        $this->state->save($db);

        return ['userId' => $userId, 'status' => 'active'];
    }

    private function isMinor(string $dateOfBirth, int $minorAge): bool
    {
        return \Carbon\Carbon::parse($dateOfBirth)->age < $minorAge;
    }

    /**
     * @param  array<string, mixed>  $db
     */
    private function nextFileNumber(array &$db): string
    {
        $seq = (int) ($db['fileSeq'] ?? 1);
        $db['fileSeq'] = $seq + 1;

        return 'DC-'.str_pad((string) $seq, 6, '0', STR_PAD_LEFT);
    }
}