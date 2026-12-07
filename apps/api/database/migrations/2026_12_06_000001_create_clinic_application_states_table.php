<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('clinic_application_states', function (Blueprint $table) {
            $table->id();
            $table->json('data');
            $table->timestamps();
        });

        Schema::create('api_sessions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('user_id', 64);
            $table->string('token', 80)->unique();
            $table->string('csrf_token', 64);
            $table->timestamp('expires_at');
            $table->timestamp('revoked_at')->nullable();
            $table->string('browser', 180)->nullable();
            $table->string('ip', 45)->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('api_sessions');
        Schema::dropIfExists('clinic_application_states');
    }
};