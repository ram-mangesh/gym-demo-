<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Lets a request through only for an active user holding the Member role of
 * their own gym. Runs on every call, so deactivating a member or changing
 * their role takes effect immediately, even for tokens already issued.
 */
class EnsureActiveMember
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (!$user || !$user->gym_id || !$user->is_active || !$user->isMember()) {
            return response()->json([
                'code' => 'not_a_member',
                'message' => 'This account does not have member access.',
            ], 403);
        }

        return $next($request);
    }
}
