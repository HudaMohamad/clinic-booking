<?php

namespace App\Http\Middleware;

use App\Models\ApiSession;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\HttpException;

class AuthenticateApiSession
{
    public function handle(Request $request, Closure $next): Response
    {
        $header = $request->header('Authorization', '');
        if (! str_starts_with($header, 'Bearer ')) {
            throw new HttpException(401, 'UNAUTHENTICATED');
        }

        $token = trim(substr($header, 7));
        $session = ApiSession::query()->where('token', $token)->first();
        if (! $session?->isActive()) {
            throw new HttpException(401, 'SESSION_EXPIRED');
        }

        $request->attributes->set('apiSession', $session);

        return $next($request);
    }
}