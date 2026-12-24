<?php

namespace App\Services;

use App\Models\User;

/**
 * Decides what a user may do in the mobile app. It follows the web portal:
 * the permission has to be granted to the user's role, and the gym's package
 * has to include the module it belongs to.
 */
class MobileAccess
{
    /** Permission => module it belongs to. Nothing else reaches the app. */
    private const PERMISSIONS = [
        'view_dashboard' => 'dashboard',
        'view_members' => 'members',
        'add_member' => 'members',
        'edit_member' => 'members',
        'change_password' => 'members',
        'view_memberships' => 'memberships',
        'view_invoices' => 'invoices',
        'view_payments' => 'payments',
        'add_payment' => 'payments',
        'scan_qr_code' => 'scan_attendance',
        'view_member_attendance' => 'member_attendance',
        'view_staff_attendance' => 'staff_attendance',
        'view_staff' => 'staff',
        'view_activity_classes' => 'activity_classes',
        'view_messages' => 'messages',
        'add_message' => 'messages',
        'view_revenue_reports' => 'reports',
        'view_exercises' => 'exercises',
        'add_exercise' => 'exercises',
        'edit_exercise' => 'exercises',
        'delete_exercise' => 'exercises',
    ];

    /** admin, staff or member of the user's own gym, or null for anyone else. */
    public static function role(User $user): ?string
    {
        return match (true) {
            !$user->gym_id => null,
            $user->isAdmin() => 'admin',
            $user->isStaff() => 'staff',
            $user->isMember() => 'member',
            default => null,
        };
    }

    /**
     * Points the gym() and user() helpers at this user. API requests have no
     * saved session, so this lasts for the current request only.
     */
    public static function enter(User $user): void
    {
        session()->put('user', $user);
        session()->put('gym', $user->gym()->first());
    }

    public static function allows(User $user, string $permission): bool
    {
        return isset(self::PERMISSIONS[$permission])
            && in_array(self::role($user), ['admin', 'staff'], true)
            && $user->getCachedPermissions()->contains($permission)
            && has_module_access(self::PERMISSIONS[$permission]);
    }

    /** @return string[] */
    public static function permissions(User $user): array
    {
        return array_values(array_filter(
            array_keys(self::PERMISSIONS),
            fn ($permission) => self::allows($user, $permission)
        ));
    }
}
