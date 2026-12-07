<?php

namespace Tests\Feature\Api;

use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ClinicApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->artisan('db:seed', ['--force' => true]);
    }

    public function test_health_endpoints(): void
    {
        $this->getJson('/api/v1/health')->assertOk()->assertJsonPath('status', 'ok');
        $this->getJson('/api/v1/health/ready')->assertOk()->assertJsonPath('database', 'up');
    }

    public function test_public_catalog_and_login_flow(): void
    {
        $this->getJson('/api/v1/public/services')->assertOk()->assertJsonStructure(['data']);
        $this->getJson('/api/v1/public/dentists')->assertOk()->assertJsonStructure(['data']);

        $login = $this->postJson('/api/v1/auth/login', [
            'email' => 'admin@clinic.local',
            'password' => 'ClinicStaff1',
        ])->assertOk();

        $token = $login->json('token');
        $headers = ['Authorization' => 'Bearer '.$token];

        $this->withHeaders($headers)
            ->getJson('/api/v1/dashboard')
            ->assertOk()
            ->assertJsonStructure(['data' => ['today', 'pending', 'patients']]);

        $this->withHeaders($headers)
            ->getJson('/api/v1/openapi.json')
            ->assertOk()
            ->assertJsonPath('info.version', '0.6.0');

        $this->withHeaders($headers)
            ->getJson('/api/v1/patients')
            ->assertOk()
            ->assertJsonStructure(['data']);

        $this->withHeaders($headers)
            ->getJson('/api/v1/appointments')
            ->assertOk()
            ->assertJsonStructure(['data']);

        $appointments = $this->withHeaders($headers)->getJson('/api/v1/appointments')->json('data');
        $confirmed = collect($appointments)->first(fn (array $a) => ($a['status'] ?? '') === 'confirmed');
        $this->assertNotEmpty($confirmed);

        $this->withHeaders($headers)
            ->patchJson('/api/v1/appointments/'.$confirmed['id'].'/status', ['status' => 'checked_in'])
            ->assertOk()
            ->assertJsonPath('ok', true);

        $this->withHeaders($headers)
            ->getJson('/api/v1/notifications')
            ->assertOk()
            ->assertJsonStructure(['data', 'unread']);

        $this->withHeaders($headers)
            ->getJson('/api/v1/staff')
            ->assertOk()
            ->assertJsonStructure(['data']);
    }

    public function test_write_mutations(): void
    {
        $token = $this->postJson('/api/v1/auth/login', [
            'email' => 'reception@clinic.local',
            'password' => 'ClinicStaff1',
        ])->json('token');

        $headers = ['Authorization' => 'Bearer '.$token];

        $patient = $this->withHeaders($headers)
            ->postJson('/api/v1/patients', [
                'fullName' => 'مريض اختبار API',
                'phone' => '+963944199999',
                'dateOfBirth' => '1993-06-01',
                'gender' => 'male',
            ])
            ->assertCreated()
            ->json('data');

        $this->assertNotEmpty($patient['id']);
        $this->assertStringStartsWith('DC-', $patient['fileNumber']);

        $day = Carbon::now('Asia/Damascus')->addDays(2)->format('Y-m-d');
        $startsAt = Carbon::parse($day.' 11:00', 'Asia/Damascus')->toIso8601String();
        $endsAt = Carbon::parse($day.' 11:30', 'Asia/Damascus')->toIso8601String();

        $booked = $this->withHeaders($headers)
            ->postJson('/api/v1/appointments', [
                'idempotencyKey' => 'test-'.uniqid(),
                'patientId' => $patient['id'],
                'dentistId' => 'st-maya',
                'startsAt' => $startsAt,
                'endsAt' => $endsAt,
                'serviceIds' => ['sv-exam'],
                'notes' => 'API test booking',
                'channel' => 'reception',
            ])
            ->assertCreated()
            ->json('created');

        $this->assertCount(1, $booked);

        $this->withHeaders($headers)
            ->getJson('/api/v1/appointments/'.$booked[0]['id'])
            ->assertOk()
            ->assertJsonPath('data.id', $booked[0]['id']);

        $this->withHeaders($headers)
            ->postJson('/api/v1/waiting-list', [
                'patientId' => $patient['id'],
                'serviceId' => 'sv-exam',
                'dentistId' => 'st-maya',
                'dateFrom' => $day,
                'dateTo' => Carbon::parse($day, 'Asia/Damascus')->addDays(7)->format('Y-m-d'),
                'timeFrom' => '09:00',
                'timeTo' => '12:00',
            ])
            ->assertCreated();
    }

    public function test_admin_and_scheduling_endpoints(): void
    {
        $token = $this->postJson('/api/v1/auth/login', [
            'email' => 'admin@clinic.local',
            'password' => 'ClinicStaff1',
        ])->json('token');

        $headers = ['Authorization' => 'Bearer '.$token];

        $this->withHeaders($headers)
            ->getJson('/api/v1/schedules/dentists/st-maya')
            ->assertOk()
            ->assertJsonStructure(['data' => ['dentist', 'rows', 'version']]);

        $day = Carbon::now('Asia/Damascus')->addDays(3)->format('Y-m-d');
        $this->withHeaders($headers)
            ->getJson('/api/v1/slots?date='.$day.'&durationMin=30&dentistId=st-maya')
            ->assertOk()
            ->assertJsonStructure(['data']);

        $settings = $this->withHeaders($headers)->getJson('/api/v1/settings')->json('data');
        $this->withHeaders($headers)
            ->patchJson('/api/v1/settings', [
                'expectedVersion' => $settings['version'],
                'patch' => ['welcomeAr' => 'أهلاً بكم — API'],
            ])
            ->assertOk()
            ->assertJsonPath('data.welcomeAr', 'أهلاً بكم — API');

        $this->withHeaders($headers)
            ->postJson('/api/v1/guardians/g-layla/verify', [
                'documentsSeen' => ['doc-id', 'doc-birth'],
                'notes' => 'verified in test',
            ])
            ->assertOk()
            ->assertJsonStructure(['expiresOn']);
    }

    public function test_users_catalog_and_roles(): void
    {
        $token = $this->postJson('/api/v1/auth/login', [
            'email' => 'admin@clinic.local',
            'password' => 'ClinicStaff1',
        ])->json('token');

        $headers = ['Authorization' => 'Bearer '.$token];

        $this->withHeaders($headers)
            ->getJson('/api/v1/users')
            ->assertOk()
            ->assertJsonStructure(['data']);

        $this->withHeaders($headers)
            ->getJson('/api/v1/roles/matrix')
            ->assertOk()
            ->assertJsonStructure(['data']);

        $this->withHeaders($headers)
            ->postJson('/api/v1/catalog/categories', [
                'nameAr' => 'فئة اختبار',
                'nameEn' => 'Test category',
            ])
            ->assertCreated();

        $this->withHeaders($headers)
            ->getJson('/api/v1/templates')
            ->assertOk()
            ->assertJsonStructure(['data']);
    }
}