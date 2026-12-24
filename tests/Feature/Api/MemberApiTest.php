<?php

namespace Tests\Feature\Api;

use App\Models\Invoice;
use App\Models\User;
use App\Models\UserMembership;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use PragmaRX\Google2FA\Google2FA;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

/** Runs against the separate test database named in phpunit.xml, which it erases. */
class MemberApiTest extends TestCase
{
    use RefreshDatabase;

    private int $gym;
    private int $otherGym;
    private User $member;

    protected function setUp(): void
    {
        parent::setUp();

        $this->gym = $this->makeGym('Fitness First', '₹');
        $this->otherGym = $this->makeGym('Other Gym', '$');
        $this->member = $this->makeUser('member@example.test', 'member', $this->gym);
    }

    // --- login -------------------------------------------------------------

    public function test_member_can_log_in_and_read_profile(): void
    {
        $login = $this->login('member@example.test')->assertOk()
            ->assertJsonPath('user.email', 'member@example.test')
            ->assertJsonPath('user.gym.name', 'Fitness First')
            ->assertJsonPath('user.role', 'member')
            ->assertJsonPath('user.permissions', []);

        $this->withToken($login->json('token'))->getJson('/api/v1/me')
            ->assertOk()
            ->assertJsonPath('data.id', $this->member->id)
            ->assertJsonMissingPath('data.password');
    }

    public function test_wrong_password_and_unknown_email_look_the_same(): void
    {
        $wrong = $this->login('member@example.test', 'nope')->assertStatus(422);
        $unknown = $this->login('nobody@example.test')->assertStatus(422);

        $this->assertSame($wrong->json(), $unknown->json());
    }

    public function test_a_user_without_a_gym_role_cannot_log_in(): void
    {
        // Such as a super admin, or someone who only registered on the website.
        User::create(['name' => 'Nobody', 'email' => 'none@example.test', 'password' => Hash::make('password'), 'is_active' => 1]);

        $this->login('none@example.test')->assertForbidden()->assertJsonPath('code', 'no_access');
        $this->assertDatabaseCount('personal_access_tokens', 0);
    }

    public function test_staff_and_admin_do_not_reach_member_endpoints(): void
    {
        $this->makeUser('admin@example.test', 'admin', $this->gym);
        $token = $this->login('admin@example.test')->assertJsonPath('user.role', 'admin')->json('token');
        $this->fresh();

        $this->withToken($token)->getJson('/api/v1/member/invoices')->assertForbidden();
    }

    public function test_inactive_member_cannot_log_in(): void
    {
        $this->member->update(['is_active' => 0]);

        $this->login('member@example.test')->assertForbidden()->assertJsonPath('code', 'inactive');
    }

    public function test_deactivating_a_member_blocks_an_issued_token(): void
    {
        $token = $this->login('member@example.test')->json('token');
        $this->member->update(['is_active' => 0]);
        $this->fresh();

        $this->withToken($token)->getJson('/api/v1/member/invoices')->assertForbidden();
    }

    public function test_login_is_rate_limited(): void
    {
        for ($i = 0; $i < 5; $i++) {
            $this->login('member@example.test', 'nope')->assertStatus(422);
        }

        $this->login('member@example.test')->assertStatus(429);
    }

    public function test_two_factor_is_required_when_enabled(): void
    {
        $secret = (new Google2FA)->generateSecretKey();
        $this->member->forceFill([
            'two_factor_secret' => encrypt($secret),
            'two_factor_recovery_codes' => encrypt(json_encode(['recovery-one'])),
            'two_factor_confirmed_at' => now(),
        ])->save();

        $this->login('member@example.test')->assertStatus(422)->assertJsonPath('code', 'two_factor_required');
        $this->login('member@example.test', 'password', ['two_factor_code' => '000'])
            ->assertStatus(422)->assertJsonPath('code', 'two_factor_invalid');
        $this->login('member@example.test', 'password', [
            'two_factor_code' => (new Google2FA)->getCurrentOtp($secret),
        ])->assertOk();

        // A recovery code works once.
        $this->login('member@example.test', 'password', ['two_factor_code' => 'recovery-one'])->assertOk();
        $this->login('member@example.test', 'password', ['two_factor_code' => 'recovery-one'])->assertStatus(422);
    }

    public function test_logout_revokes_the_token(): void
    {
        $token = $this->login('member@example.test')->json('token');
        $this->fresh();

        $this->withToken($token)->postJson('/api/v1/logout')->assertNoContent();
        $this->fresh();
        $this->withToken($token)->getJson('/api/v1/me')->assertUnauthorized();
    }

    public function test_expired_token_is_rejected(): void
    {
        $token = $this->login('member@example.test')->json('token');

        $this->fresh();
        $this->travel(91)->days();
        $this->withToken($token)->getJson('/api/v1/me')->assertUnauthorized();
    }

    public function test_every_endpoint_needs_a_token(): void
    {
        $this->getJson('/api/v1/me')->assertUnauthorized();
        foreach (['membership', 'qr', 'invoices', 'invoices/1', 'payments', 'attendance', 'classes', 'messages'] as $path) {
            $this->getJson("/api/v1/member/$path")->assertUnauthorized();
        }
    }

    // --- isolation ---------------------------------------------------------

    public function test_member_sees_only_own_invoices_payments_and_attendance(): void
    {
        $sameGym = $this->makeUser('friend@example.test', 'member', $this->gym);
        $elsewhere = $this->makeUser('far@example.test', 'member', $this->otherGym);

        $mine = $this->makeInvoice($this->member, 1000, 400);
        $friends = $this->makeInvoice($sameGym, 2000, 2000);
        $far = $this->makeInvoice($elsewhere, 3000, 0);
        foreach ([$this->member, $sameGym, $elsewhere] as $user) {
            $this->checkIn($user, now());
        }

        $this->actAsMember();

        $this->getJson('/api/v1/member/invoices')->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $mine->id)
            ->assertJsonPath('data.0.due.amount', 600)
            ->assertJsonPath('data.0.due.formatted', '₹600.00');

        $this->getJson("/api/v1/member/invoices/{$mine->id}")->assertOk()
            ->assertJsonPath('data.items.0.name', 'Monthly plan')
            ->assertJsonCount(1, 'data.payments');
        $this->getJson("/api/v1/member/invoices/{$friends->id}")->assertNotFound();
        $this->getJson("/api/v1/member/invoices/{$far->id}")->assertNotFound();

        $this->getJson('/api/v1/member/payments')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/member/attendance')->assertOk()->assertJsonCount(1, 'data.records');

        // Ids passed by the caller are ignored.
        $this->getJson("/api/v1/member/payments?user_id={$sameGym->id}")->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.invoice_id', $mine->id);
    }

    // --- content -----------------------------------------------------------

    public function test_membership_past_its_expiry_date_is_reported_expired(): void
    {
        $plan = $this->makePlan();
        $this->makeMembership($plan, 'active', now()->subDays(40), now()->subDays(10));
        $this->actAsMember();

        $this->getJson('/api/v1/member/membership')->assertOk()
            ->assertJsonPath('data.current.plan', 'Gold')
            ->assertJsonPath('data.current.status', 'expired')
            ->assertJsonPath('data.current.days_left', null);
    }

    public function test_current_membership_is_the_active_one_not_the_upcoming_one(): void
    {
        $plan = $this->makePlan();
        $active = $this->makeMembership($plan, 'active', now()->subDays(20), now()->addDays(10));
        $this->makeMembership($plan, 'upcoming', now()->addDays(11), now()->addDays(40));
        $this->actAsMember();

        $this->getJson('/api/v1/member/membership')->assertOk()
            ->assertJsonPath('data.current.id', $active->id)
            ->assertJsonPath('data.current.days_left', 10)
            ->assertJsonPath('data.history.0.status', 'upcoming');
    }

    public function test_member_without_a_plan_gets_empty_results(): void
    {
        $this->actAsMember();

        $this->getJson('/api/v1/member/membership')->assertOk()->assertJsonPath('data.current', null);
        $this->getJson('/api/v1/member/classes')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/member/messages')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_attendance_is_filtered_by_month(): void
    {
        $this->checkIn($this->member, now()->startOfMonth()->addHours(9));
        $this->checkIn($this->member, now()->startOfMonth()->addHours(18));
        $this->checkIn($this->member, now()->subMonthNoOverflow()->startOfMonth()->addHours(7));
        $this->actAsMember();

        $this->getJson('/api/v1/member/attendance')->assertOk()
            ->assertJsonCount(2, 'data.records')
            ->assertJsonPath('data.days_present', 1);
        $this->getJson('/api/v1/member/attendance?month=' . now()->subMonthNoOverflow()->format('Y-m'))
            ->assertJsonCount(1, 'data.records')
            ->assertJsonPath('data.records.0.check_in', '07:00');
        $this->getJson('/api/v1/member/attendance?month=bad')->assertStatus(422);
    }

    public function test_messages_include_direct_and_broadcast_but_not_others(): void
    {
        $friend = $this->makeUser('friend@example.test', 'member', $this->gym);
        $this->makeMessage('To everyone', $this->gym, 'members');
        $this->makeMessage('To me', $this->gym, 'members', [$this->member->id]);
        $this->makeMessage('To friend', $this->gym, 'members', [$friend->id]);
        $this->makeMessage('To staff', $this->gym, 'staff');
        $this->makeMessage('Other gym', $this->otherGym, 'members');
        $this->actAsMember();

        $subjects = collect($this->getJson('/api/v1/member/messages')->assertOk()->json('data'))->pluck('subject');

        $this->assertEqualsCanonicalizing(['To everyone', 'To me'], $subjects->all());
    }

    public function test_classes_come_from_the_members_plan(): void
    {
        $plan = $this->makePlan();
        $this->makeMembership($plan, 'active', now()->subDay(), now()->addDays(20));
        $trainer = $this->makeUser('trainer@example.test', 'staff', $this->gym);
        $yoga = $this->insert('activity_classes', ['name' => 'Yoga', 'duration' => 60, 'is_active' => 1, 'gym_id' => $this->gym]);
        $this->insert('activity_classes', ['name' => 'Boxing', 'duration' => 60, 'is_active' => 1, 'gym_id' => $this->gym]);
        $this->insert('membership_activity_classes', ['membership_id' => $plan, 'activity_class_id' => $yoga, 'gym_id' => $this->gym]);
        $slot = $this->insert('available_time_slots', [
            'activity_class_id' => $yoga, 'user_id' => $trainer->id, 'start_time' => '07:00', 'end_time' => '08:00',
            'type' => 'weekly', 'day_of_week' => 1, 'status' => 'active', 'gym_id' => $this->gym,
        ]);
        $this->insert('member_enrollments', [
            'user_id' => $this->member->id, 'available_time_slot_id' => $slot, 'status' => 'enrolled', 'gym_id' => $this->gym,
        ]);
        $this->actAsMember();

        $this->getJson('/api/v1/member/classes')->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.name', 'Yoga')
            ->assertJsonPath('data.0.slots.0.start', '07:00')
            ->assertJsonPath('data.0.slots.0.trainer', $trainer->name)
            ->assertJsonPath('data.0.slots.0.enrolled', true);
    }

    public function test_qr_is_a_png(): void
    {
        $this->actAsMember();

        $png = base64_decode($this->getJson('/api/v1/member/qr')->assertOk()->json('data.png_base64'));

        $this->assertStringStartsWith("\x89PNG", $png);
        $this->assertNotNull($this->member->fresh()->scan_code);
    }

    // --- helpers -----------------------------------------------------------

    private function login(string $email, string $password = 'password', array $extra = [])
    {
        $this->fresh();

        return $this->postJson('/api/v1/login', ['email' => $email, 'password' => $password] + $extra);
    }

    /** Real requests start with no resolved user and no session. */
    private function fresh(): void
    {
        $this->app['auth']->forgetGuards();
        session()->flush();
    }

    private function actAsMember(): void
    {
        $token = $this->login('member@example.test')->json('token');
        $this->fresh();
        $this->withToken($token);
    }

    private function insert(string $table, array $row): int
    {
        return DB::table($table)->insertGetId($row + ['created_at' => now(), 'updated_at' => now()]);
    }

    private function makeGym(string $name, string $symbol): int
    {
        $gym = $this->insert('gyms', ['name' => $name, 'slug' => str($name)->slug()]);
        $currency = $this->insert('currencies', [
            'name' => $name, 'symbol' => $symbol, 'code' => 'XXX', 'decimal_places' => 2,
            'decimal_point' => '.', 'thousands_separator' => ',', 'gym_id' => $gym,
        ]);
        DB::table('gyms')->where('id', $gym)->update(['currency_id' => $currency]);

        return $gym;
    }

    private function makeUser(string $email, string $role, int $gym): User
    {
        $user = User::create([
            'name' => ucfirst(strtok($email, '@')), 'email' => $email,
            'password' => Hash::make('password'), 'is_active' => 1, 'gym_id' => $gym,
        ]);
        Role::firstOrCreate(['name' => "$role-$gym", 'guard_name' => 'web'], ['display_name' => ucfirst($role)]);

        return $user->assignRole("$role-$gym");
    }

    private function makeInvoice(User $user, float $total, float $paid): Invoice
    {
        $id = $this->insert('invoices', [
            'user_id' => $user->id, 'invoice_date' => now()->toDateString(), 'due_date' => now()->toDateString(),
            'invoice_prefix' => 'INV-', 'invoice_number' => (string) $user->id,
            'status' => $paid >= $total ? 'paid' : 'unpaid',
            'sub_total' => $total, 'discount_value' => 0, 'discount_amount' => 0, 'total_amount' => $total, 'gym_id' => $user->gym_id,
        ]);
        $this->insert('invoice_details', [
            'invoice_id' => $id, 'name' => 'Monthly plan', 'quantity' => 1,
            'unit_price' => $total, 'amount' => $total, 'gym_id' => $user->gym_id,
        ]);
        if ($paid > 0) {
            $this->insert('payments', [
                'user_id' => $user->id, 'invoice_id' => $id, 'amount_paid' => $paid,
                'payment_date' => now(), 'status' => 'completed', 'gym_id' => $user->gym_id,
            ]);
        }

        return Invoice::withoutGlobalScopes()->find($id);
    }

    private function checkIn(User $user, $at): void
    {
        $this->insert('attendances', [
            'user_id' => $user->id, 'gym_id' => $user->gym_id, 'role_type' => 'member',
            'status' => 'present', 'check_in_at' => $at,
        ]);
    }

    private function makePlan(): int
    {
        return $this->insert('memberships', ['name' => 'Gold', 'is_active' => 1, 'gym_id' => $this->gym]);
    }

    private function makeMembership(int $plan, string $status, $start, $end): UserMembership
    {
        $id = $this->insert('user_memberships', [
            'user_id' => $this->member->id, 'membership_id' => $plan, 'membership_status' => $status,
            'membership_start_date' => $start->toDateString(), 'membership_expiry_date' => $end->toDateString(),
            'gym_id' => $this->gym,
        ]);

        return UserMembership::withoutGlobalScopes()->find($id);
    }

    private function makeMessage(string $subject, int $gym, string $type, array $to = []): void
    {
        $id = $this->insert('messages', [
            'subject' => $subject, 'body' => '<p>Hello</p>', 'created_by' => $this->member->id,
            'recipient_type' => $type, 'recipient_ids' => json_encode($to), 'gym_id' => $gym,
        ]);
        foreach ($to as $user) {
            $this->insert('message_recipients', ['message_id' => $id, 'user_id' => $user]);
        }
    }
}
