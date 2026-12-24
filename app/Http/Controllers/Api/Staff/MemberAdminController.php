<?php

namespace App\Http\Controllers\Api\Staff;

use App\Http\Resources\Member\InvoiceResource;
use App\Http\Resources\Member\MembershipResource;
use App\Models\Invoice;
use App\Models\MembershipFrequency;
use App\Models\User;
use App\Services\AssignMembership;
use App\Traits\HasPackageLimitCheck;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class MemberAdminController extends StaffApiController
{
    use HasPackageLimitCheck;

    // Read by HasPackageLimitCheck.
    protected $memberRole;
    protected $staffRole;

    public function index(Request $request)
    {
        $data = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'plan' => ['nullable', 'in:active,expiring,inactive'],
        ]);

        $today = now()->toDateString();
        $running = fn ($q) => $q->select(DB::raw(1))->from('user_memberships')
            ->whereColumn('user_memberships.user_id', 'users.id')
            ->whereIn('membership_status', ['active', 'Active'])
            ->whereDate('membership_expiry_date', '>=', $today);

        $query = $this->searchPeople($this->people('member'), $data['search'] ?? null)
            ->when(($data['plan'] ?? null) === 'active', fn ($q) => $q->whereExists($running))
            ->when(($data['plan'] ?? null) === 'inactive', fn ($q) => $q->whereNotExists($running))
            ->when(($data['plan'] ?? null) === 'expiring', fn ($q) => $q->whereExists(
                fn ($m) => $running($m)->whereDate('membership_expiry_date', '<=', now()->addDays(7)->toDateString())
            ))
            ->orderBy('name')
            ->orderBy('id');

        return $this->rows($request, $query, function ($users) use ($request) {
            $plans = $this->memberships($users->modelKeys())->groupBy('user_id');

            return $users->map(function (User $user) use ($plans, $request) {
                $current = $this->currentMembership($plans[$user->id] ?? collect());

                return $this->summary($user) + [
                    'membership' => $current ? (new MembershipResource($current))->resolve($request) : null,
                ];
            });
        });
    }

    public function show(Request $request, int $member)
    {
        return response()->json(['data' => $this->detail($request, $this->member($member))]);
    }

    /** The password is random and returned only here, for staff to pass on. */
    public function store(Request $request)
    {
        $data = $this->validated($request);
        $this->memberRole = 'member-' . gym()->id;

        if (!$this->checkLimit('members')) {
            $this->refuse('member_limit', $this->getLimitReachedMessage('members'));
        }

        $password = User::newPassword();
        $user = DB::transaction(function () use ($data, $password) {
            $user = User::create($data + ['password' => Hash::make($password), 'is_active' => 1]);
            $user->assignRole($this->memberRole);

            return $user;
        });

        return response()->json(['data' => ['id' => $user->id, 'password' => $password]], 201);
    }

    public function update(Request $request, int $member)
    {
        $user = $this->member($member);
        $user->update($this->validated($request, $user));

        return response()->json(['data' => ['id' => $user->id]]);
    }

    /** Signs the member out of the app everywhere. */
    public function resetPassword(int $member)
    {
        $user = $this->member($member);
        $password = User::newPassword();

        DB::transaction(function () use ($user, $password) {
            $user->forceFill(['password' => Hash::make($password), 'remember_token' => Str::random(60)])->save();
            $user->tokens()->delete();
        });

        return response()->json(['data' => ['id' => $user->id, 'password' => $password]]);
    }

    public function assignPlan(Request $request, int $member, AssignMembership $assign)
    {
        $user = $this->member($member);
        $data = $request->validate(['option_id' => ['required', 'integer']]);
        $option = MembershipFrequency::with(['membership.services', 'frequency'])
            ->whereHas('membership', fn ($q) => $q->where('is_active', true))
            ->findOrFail($data['option_id']);

        return $this->once($request, function () use ($user, $option, $assign) {
            [$plan, $problem] = $assign->handle($user, $option);

            if ($problem === 'plan_waiting') {
                $this->refuse($problem, 'The next plan is already set.');
            }
            if ($problem === 'plan_renews') {
                $this->refuse($problem, 'This plan renews automatically.');
            }

            return ['id' => $plan->id, 'status' => $plan->membership_status];
        });
    }

    private function member(int $id): User
    {
        return $this->people('member')->findOrFail($id);
    }

    private function summary(User $user): array
    {
        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'phone' => $user->phone_number,
            'active' => (bool) $user->is_active,
        ];
    }

    private function detail(Request $request, User $user): array
    {
        $plans = $this->memberships([$user->id]);
        $current = $this->currentMembership($plans);

        $detail = $this->summary($user) + [
            'date_of_birth' => $user->date_of_birth ? substr($user->date_of_birth, 0, 10) : null,
            'gender' => $user->gender,
            'address' => $user->address,
            'city' => $user->city,
            'state' => $user->state,
            'emergency_contact_name' => $user->emergency_contact_name,
            'emergency_contact_phone' => $user->emergency_contact_phone,
            'membership' => $current ? (new MembershipResource($current))->resolve($request) : null,
            'other_memberships' => MembershipResource::collection(
                $plans->reject(fn ($m) => $m->is($current))->values()
            )->resolve($request),
        ];

        if ($this->can('view_invoices')) {
            $detail['due'] = $this->money($request, $this->dueOf($user->id));
            $detail['invoices'] = InvoiceResource::collection(
                Invoice::with('payments')->where('user_id', $user->id)
                    ->orderByDesc('invoice_date')->orderByDesc('id')->limit(20)->get()
            )->resolve($request);
        }

        if ($this->can('view_member_attendance')) {
            $detail['last_visit'] = $user->attendances()
                ->where('gym_id', $user->gym_id)
                ->latest('check_in_at')
                ->first()?->check_in_at?->format('Y-m-d H:i');
        }

        return $detail;
    }

    /** Same rules as the member form on the web. */
    private function validated(Request $request, ?User $user = null): array
    {
        $phone = ['string', 'regex:/^[0-9\s\-\+\(\)]*$/', 'min:10', 'max:20'];

        return $request->validate([
            'name' => ['required', 'string', 'min:3', 'max:255'],
            'email' => ['required', 'email', 'max:255', Rule::unique('users', 'email')->ignore($user?->id)],
            'phone_number' => ['required', ...$phone],
            'date_of_birth' => ['nullable', 'date_format:Y-m-d', 'before:today'],
            'gender' => ['nullable', 'in:male,female,other'],
            'address' => ['nullable', 'string', 'max:255'],
            'city' => ['nullable', 'string', 'max:255'],
            'state' => ['nullable', 'string', 'max:255'],
            'emergency_contact_name' => ['nullable', 'string', 'max:255'],
            'emergency_contact_phone' => ['nullable', ...$phone],
        ]);
    }
}
