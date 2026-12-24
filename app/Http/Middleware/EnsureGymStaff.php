<?php

namespace App\Http\Middleware;

use App\Services\MobileAccess;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Lets a request through only for an active admin or staff user of a gym who
 * holds at least one of the given permissions. Checked on every call, so a
 * role change takes effect for tokens already issued.
 */
class EnsureGymStaff
{
    public function handle(Request $request, Closure $next, string ...$permissions): Response
    {
        $user = $request->user();

        if (!$user || !$user->is_active || !in_array(MobileAccess::role($user), ['admin', 'staff'], true)) {
            return response()->json([
                'code' => 'no_access',
                'message' => 'This account does not have staff access.',
            ], 403);
        }

        MobileAccess::enter($user);

        foreach ($permissions as $permission) {
            if (MobileAccess::allows($user, $permission)) {
                return $next($request);
            }
        }

        return response()->json([
            'code' => 'forbidden',
            'message' => 'You do not have permission to do this.',
        ], 403);
    }
}
