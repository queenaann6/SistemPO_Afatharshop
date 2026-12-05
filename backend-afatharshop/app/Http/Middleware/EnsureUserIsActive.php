<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureUserIsActive
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user('api') ?? $request->user();

        if ($user && isset($user->is_active) && !$user->is_active) {
            return response()->json([
                'success' => false,
                'code'    => 'ACCOUNT_INACTIVE',
                'message' => 'Akun Anda sedang dinonaktifkan. Silakan hubungi Admin atau Owner.',
            ], 403);
        }

        return $next($request);
    }
}
