<?php

use App\Http\Controllers\Api\V1\AppointmentController;
use App\Http\Controllers\Api\V1\AuditLogController;
use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\CatalogController;
use App\Http\Controllers\Api\V1\ClaimController;
use App\Http\Controllers\Api\V1\ClinicSettingsController;
use App\Http\Controllers\Api\V1\ClinicStateController;
use App\Http\Controllers\Api\V1\DashboardController;
use App\Http\Controllers\Api\V1\GuardianController;
use App\Http\Controllers\Api\V1\HealthController;
use App\Http\Controllers\Api\V1\HoldController;
use App\Http\Controllers\Api\V1\NotificationController;
use App\Http\Controllers\Api\V1\OpenApiController;
use App\Http\Controllers\Api\V1\PatientController;
use App\Http\Controllers\Api\V1\PublicClinicController;
use App\Http\Controllers\Api\V1\QueueController;
use App\Http\Controllers\Api\V1\ScheduleController;
use App\Http\Controllers\Api\V1\RoleController;
use App\Http\Controllers\Api\V1\SearchController;
use App\Http\Controllers\Api\V1\SlotController;
use App\Http\Controllers\Api\V1\StaffController;
use App\Http\Controllers\Api\V1\TemplateController;
use App\Http\Controllers\Api\V1\UserController;
use App\Http\Middleware\AuthenticateApiSession;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    Route::get('/health', [HealthController::class, 'live']);
    Route::get('/health/ready', [HealthController::class, 'ready']);
    Route::get('/openapi.json', [OpenApiController::class, 'show']);
    Route::get('/public/bootstrap', [PublicClinicController::class, 'bootstrap']);
    Route::get('/public/services', [PublicClinicController::class, 'services']);
    Route::get('/public/dentists', [PublicClinicController::class, 'dentists']);

    Route::post('/auth/register', [AuthController::class, 'register']);
    Route::post('/auth/forgot-password', [AuthController::class, 'forgotPassword']);
    Route::post('/auth/resend-verification', [AuthController::class, 'resendVerification']);
    Route::post('/auth/login', [AuthController::class, 'login'])->middleware('throttle:10,1');

    Route::middleware(AuthenticateApiSession::class)->group(function () {
        Route::get('/auth/session', [AuthController::class, 'session']);
        Route::post('/auth/logout', [AuthController::class, 'logout']);
        Route::get('/clinic-state', [ClinicStateController::class, 'show']);
        Route::put('/clinic-state', [ClinicStateController::class, 'update']);
        Route::get('/dashboard', [DashboardController::class, 'show']);
        Route::get('/audit-logs', [AuditLogController::class, 'index']);

        Route::get('/patients', [PatientController::class, 'index']);
        Route::post('/patients', [PatientController::class, 'store']);
        Route::get('/patients/{id}', [PatientController::class, 'show']);
        Route::patch('/patients/{id}', [PatientController::class, 'update']);
        Route::post('/patients/{id}/archive', [PatientController::class, 'archive']);
        Route::post('/patients/{id}/reset-no-show', [PatientController::class, 'resetNoShow']);
        Route::get('/search/patients', [SearchController::class, 'patients']);

        Route::get('/slots', [SlotController::class, 'index']);
        Route::post('/holds', [HoldController::class, 'store']);

        Route::get('/appointments', [AppointmentController::class, 'index']);
        Route::post('/appointments', [AppointmentController::class, 'store']);
        Route::get('/appointments/{id}', [AppointmentController::class, 'show']);
        Route::post('/appointments/{id}/reschedule', [AppointmentController::class, 'reschedule']);
        Route::patch('/appointments/{id}/status', [AppointmentController::class, 'updateStatus']);
        Route::patch('/appointments/{id}/notes', [AppointmentController::class, 'updateNotes']);

        Route::get('/notifications', [NotificationController::class, 'index']);
        Route::post('/notifications/read-all', [NotificationController::class, 'markAllRead']);
        Route::post('/notifications/{id}/read', [NotificationController::class, 'markRead']);

        Route::get('/staff', [StaffController::class, 'index']);
        Route::post('/staff', [StaffController::class, 'store']);
        Route::patch('/staff/{id}', [StaffController::class, 'update']);
        Route::post('/staff/{id}/status', [StaffController::class, 'toggleStatus']);
        Route::post('/staff/specializations', [StaffController::class, 'storeSpecialization']);

        Route::get('/schedules/overview', [ScheduleController::class, 'overview']);
        Route::get('/schedules/dentists/{dentistId}', [ScheduleController::class, 'show']);
        Route::put('/schedules/dentists/{dentistId}', [ScheduleController::class, 'update']);
        Route::put('/schedules/dentists/{dentistId}/services', [ScheduleController::class, 'saveDentistServices']);
        Route::post('/schedules/exceptions', [ScheduleController::class, 'storeException']);
        Route::delete('/schedules/exceptions/{id}', [ScheduleController::class, 'destroyException']);
        Route::post('/schedules/appointments/flag', [ScheduleController::class, 'flagAppointments']);
        Route::post('/schedules/assistants', [ScheduleController::class, 'storeAssistant']);

        Route::get('/catalog', [CatalogController::class, 'show']);
        Route::post('/catalog/services', [CatalogController::class, 'storeService']);
        Route::post('/catalog/categories', [CatalogController::class, 'storeCategory']);
        Route::post('/catalog/packages', [CatalogController::class, 'storePackage']);
        Route::post('/catalog/discounts', [CatalogController::class, 'storeDiscount']);

        Route::get('/templates', [TemplateController::class, 'index']);
        Route::post('/templates', [TemplateController::class, 'store']);

        Route::get('/users', [UserController::class, 'index']);
        Route::post('/users/invite', [UserController::class, 'invite']);
        Route::patch('/users/{id}', [UserController::class, 'update']);
        Route::post('/users/{id}/status', [UserController::class, 'setStatus']);
        Route::post('/users/{id}/reset-password', [UserController::class, 'sendReset']);
        Route::post('/users/{id}/manager', [UserController::class, 'setManager']);

        Route::get('/roles/matrix', [RoleController::class, 'matrix']);
        Route::post('/roles/matrix', [RoleController::class, 'updateGroup']);

        Route::get('/settings', [ClinicSettingsController::class, 'show']);
        Route::patch('/settings', [ClinicSettingsController::class, 'update']);

        Route::get('/waiting-list', [QueueController::class, 'waiting']);
        Route::post('/waiting-list', [QueueController::class, 'storeWaiting']);
        Route::post('/waiting-list/{id}/cancel', [QueueController::class, 'cancelWaiting']);
        Route::get('/claims', [QueueController::class, 'claims']);
        Route::post('/claims/{id}/decision', [ClaimController::class, 'decide']);
        Route::get('/guardians', [QueueController::class, 'guardians']);
        Route::post('/guardians', [GuardianController::class, 'store']);
        Route::post('/guardians/{id}/verify', [GuardianController::class, 'verify']);
        Route::post('/guardians/{id}/action', [GuardianController::class, 'act']);
    });
});