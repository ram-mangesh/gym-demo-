<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;

/** Gives the demo fixed sign-ins, and replaces the random emails, which could belong to real people. */
class DemoAccountSeeder extends Seeder
{
    public const PASSWORD = 'password123';

    public function run(): void
    {
        $people = User::withoutGlobalScopes()->with('roles')->orderBy('id')->get();
        $kind = fn (User $user) => str($user->roles->first()?->name ?? '')->before('-')->value();

        $staff = $people->first(fn (User $user) => $kind($user) === 'staff');
        $member = $people->first(fn (User $user) => $kind($user) === 'member'
            && $user->latestMembership?->membership_status === 'active')
            ?? $people->first(fn (User $user) => $kind($user) === 'member');

        foreach ($people as $user) {
            $email = match (true) {
                $kind($user) === 'admin' => 'admin@example.com',
                $user->is($staff) => 'staff@example.com',
                $user->is($member) => 'member@example.com',
                default => $kind($user) . $user->id . '@example.com',
            };
            $user->forceFill(['email' => $email, 'password' => Hash::make(self::PASSWORD), 'is_active' => true])->save();
        }

        // The sample staff use these pictures, which are not part of the uploads folder.
        foreach (['male', 'female'] as $picture) {
            Storage::disk('public')->put("profile-photos/staff/$picture.svg", file_get_contents(public_path("images/$picture.svg")));
        }
    }
}
