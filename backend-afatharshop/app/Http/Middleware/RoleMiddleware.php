<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RoleMiddleware
{
    public function handle(
        Request $request,
        Closure $next,
        string ...$roles
    ): Response {
        $user = $request->user('api') ?? $request->user();

        if ($user && isset($user->is_active) && !$user->is_active) {
            return response()->json([
                'success' => false,
                'code'    => 'ACCOUNT_INACTIVE',
                'message' => 'Akun Anda sedang dinonaktifkan. Silakan hubungi Admin atau Owner.',
            ], 403);
        }

        $userRole = strtolower(trim((string) ($user?->role ?? '')));
        if ($userRole === 'purchasing') $userRole = 'marketing';
        if ($userRole === 'keuangan') $userRole = 'finance';
        if ($userRole === 'direksi') $userRole = 'owner';

        if (!$user || !in_array($userRole, $roles, true)) {
            return response()->json([
                'success' => false,
                'message' => 'Akses ditolak.',
            ], 403);
        }

        return $next($request);
    }
}
