<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class ApiSession extends Model
{
    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'id',
        'user_id',
        'token',
        'csrf_token',
        'expires_at',
        'revoked_at',
        'browser',
        'ip',
    ];

    protected function casts(): array
    {
        return [
            'expires_at' => 'datetime',
            'revoked_at' => 'datetime',
        ];
    }

    public static function issue(string $userId, string $browser, string $ip, int $absoluteHours): self
    {
        return self::query()->create([
            'id' => (string) Str::uuid(),
            'user_id' => $userId,
            'token' => Str::random(48),
            'csrf_token' => Str::random(32),
            'expires_at' => now()->addHours($absoluteHours),
            'browser' => $browser,
            'ip' => $ip,
        ]);
    }

    public function isActive(): bool
    {
        return $this->revoked_at === null && $this->expires_at->isFuture();
    }
}