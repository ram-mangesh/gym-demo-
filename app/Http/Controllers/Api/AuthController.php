<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\Member\ProfileResource;
use App\Models\User;
use App\Services\MobileAccess;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Laravel\Fortify\Contracts\TwoFactorAuthenticationProvider;

class AuthController extends Controller
{
    private const TOKEN_DAYS = 90;

    public function login(Request $request, TwoFactorAuthenticationProvider $twoFactor)
    {
        $data = $request->validate([
            'email' => ['required', 'string', 'email', 'max:255'],
            'password' => ['required', 'string', 'max:255'],
            'two_factor_code' => ['nullable', 'string', 'max:64'],
            'device_name' => ['nullable', 'string', 'max:100'],
        ]);

        $user = User::withoutGlobalScopes()->where('email', $data['email'])->first();

        if (!$user || !Hash::check($data['password'], $user->password)) {
            return $this->fail('invalid_credentials', 'Email or password is incorrect.', 422);
        }

        if ($user->hasEnabledTwoFactorAuthentication()) {
            if (empty($data['two_factor_code'])) {
                return $this->fail('two_factor_required', 'Enter your two-factor code.', 422);
            }

            if (!$this->passesTwoFactor($user, $data['two_factor_code'], $twoFactor)) {
                return $this->fail('two_factor_invalid', 'The two-factor code is incorrect.', 422);
            }
        }

        if (!$user->is_active) {
            return $this->fail('inactive', 'Your account is inactive. Please contact your gym.', 403);
        }

        $role = MobileAccess::role($user);

        if (!$role) {
            return $this->fail('no_access', 'This account cannot use the app. Please use the web portal.', 403);
        }

        auth()->setUser($user);
        MobileAccess::enter($user);

        $token = $user->createToken(
            $data['device_name'] ?? 'GymMane',
            [$role === 'member' ? 'member' : 'staff'],
            now()->addDays(self::TOKEN_DAYS)
        );

        return response()->json([
            'token' => $token->plainTextToken,
            'expires_at' => $token->accessToken->expires_at->toIso8601String(),
            'user' => (new ProfileResource($user))->resolve($request),
        ]);
    }

    public function me(Request $request)
    {
        $user = $request->user();

        if (!$user->is_active || !MobileAccess::role($user)) {
            return $this->fail('no_access', 'This account cannot use the app.', 403);
        }

        MobileAccess::enter($user);

        return new ProfileResource($user);
    }

    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()->delete();

        return response()->noContent();
    }

    private function passesTwoFactor(User $user, string $code, TwoFactorAuthenticationProvider $twoFactor): bool
    {
        if ($twoFactor->verify(decrypt($user->two_factor_secret), $code)) {
            return true;
        }

        $recovery = collect($user->recoveryCodes())->first(fn ($stored) => hash_equals($stored, $code));

        if ($recovery) {
            $user->replaceRecoveryCode($recovery);
            return true;
        }

        return false;
    }

    private function fail(string $code, string $message, int $status)
    {
        return response()->json(['code' => $code, 'message' => $message], $status);
    }
}
