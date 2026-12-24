<?php

namespace App\Http\Controllers\Api\Staff;

use App\Http\Resources\Member\MembershipResource;
use App\Models\Attendance;
use App\Models\User;
use App\Services\MobileAccess;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

class AttendanceController extends StaffApiController
{
    /** A second check-in within this time is taken for a repeated tap. */
    private const REPEAT_MINUTES = 5;

    /** Everyone who came in on one day, limited to the groups the user may see. */
    public function day(Request $request)
    {
        $data = $request->validate(['date' => ['nullable', 'date_format:Y-m-d']]);
        $date = isset($data['date']) ? Carbon::createFromFormat('!Y-m-d', $data['date']) : now();

        $groups = array_merge(
            $this->can('view_member_attendance') ? ['member'] : [],
            $this->can('view_staff_attendance') ? ['staff', 'admin'] : []
        );

        $rows = Attendance::with('user')
            ->where('gym_id', $request->user()->gym_id)
            ->whereIn('role_type', $groups)
            ->whereBetween('check_in_at', [$date->copy()->startOfDay(), $date->copy()->endOfDay()])
            ->orderByDesc('check_in_at')
            ->get();

        return response()->json(['data' => [
            'date' => $date->toDateString(),
            'members' => $rows->where('role_type', 'member')->count(),
            'staff' => $rows->where('role_type', '!=', 'member')->count(),
            'records' => $rows->map(fn (Attendance $a) => [
                'id' => $a->id,
                'name' => $a->user?->name,
                'role' => $a->role_type,
                'check_in' => $a->check_in_at->format('H:i'),
                'status' => $a->status,
            ])->values(),
        ]]);
    }

    /** Finds the person to check in, as the search box on the web scanner. */
    public function findPeople(Request $request)
    {
        $search = $request->validate(['search' => ['required', 'string', 'min:2', 'max:100']])['search'];

        $users = $this->searchPeople($this->people('member', 'staff', 'admin'), $search)
            ->where('is_active', 1)
            ->orderBy('name')
            ->limit(20)
            ->get();

        return response()->json(['data' => $users->map(fn (User $u) => [
            'id' => $u->id,
            'name' => $u->name,
            'phone' => $u->phone_number,
            'role' => MobileAccess::role($u),
        ])]);
    }

    public function checkIn(Request $request)
    {
        $id = $request->validate(['user_id' => ['required', 'integer']])['user_id'];
        $user = $this->people('member', 'staff', 'admin')->where('is_active', 1)->findOrFail($id);
        $role = MobileAccess::role($user);

        [$visit, $repeated] = Cache::lock("check-in:{$user->id}", 10)->block(5, function () use ($user, $role) {
            $recent = Attendance::where('gym_id', $user->gym_id)
                ->where('user_id', $user->id)
                ->where('check_in_at', '>=', now()->subMinutes(self::REPEAT_MINUTES))
                ->latest('check_in_at')
                ->first();

            return $recent ? [$recent, true] : [Attendance::create([
                'user_id' => $user->id,
                'gym_id' => $user->gym_id,
                'role_type' => $role,
                'status' => 'present',
                'check_in_at' => now(),
                'method' => 'manual',
                'notes' => 'Mobile app check-in',
            ]), false];
        });

        $plan = $role === 'member' ? $this->currentMembership($this->memberships([$user->id])) : null;

        return response()->json(['data' => [
            'name' => $user->name,
            'role' => $role,
            'time' => $visit->check_in_at->format('H:i'),
            'repeated' => $repeated,
            'membership' => $plan ? (new MembershipResource($plan))->resolve($request) : null,
            'due' => $role === 'member' && $this->can('view_invoices')
                ? $this->money($request, $this->dueOf($user->id))
                : null,
        ]]);
    }
}
