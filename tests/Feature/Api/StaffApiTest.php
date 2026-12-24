<?php

namespace Tests\Feature\Api;

use App\Livewire\Exercise\CreateEditExercise;
use App\Livewire\Exercise\ExerciseLibrary;
use App\Livewire\Member\CreateEditMember;
use App\Mail\MessageMail;
use App\Models\Exercise;
use App\Models\User;
use App\Notifications\MembershipRenewed;
use App\Services\ExerciseCatalog;
use App\Services\MobileAccess;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Livewire\Livewire;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

/** Runs against the separate test database named in phpunit.xml, which it erases. */
class StaffApiTest extends TestCase
{
    use RefreshDatabase;

    private const STAFF = [
        'view_dashboard', 'view_members', 'add_member', 'edit_member', 'view_memberships', 'view_invoices',
        'view_payments', 'add_payment', 'scan_qr_code', 'view_member_attendance', 'view_staff_attendance',
        'view_activity_classes', 'view_messages', 'add_message', 'view_exercises',
    ];
    private const ADMIN_ONLY = [
        'view_staff', 'change_password', 'view_revenue_reports', 'add_exercise', 'edit_exercise', 'delete_exercise',
    ];
    private const MODULES = [
        'dashboard', 'members', 'memberships', 'invoices', 'payments', 'scan_attendance', 'member_attendance',
        'staff_attendance', 'staff', 'activity_classes', 'messages', 'reports', 'exercises',
    ];

    private int $gym;
    private int $otherGym;
    private User $member;
    private User $stranger;

    protected function setUp(): void
    {
        parent::setUp();

        $this->gym = $this->makeGym('Fitness First');
        $this->otherGym = $this->makeGym('Other Gym');
        $this->member = $this->makeUser('member', $this->gym);
        $this->stranger = $this->makeUser('member', $this->otherGym, 'stranger');
        $this->makeUser('admin', $this->gym);
        $this->makeUser('staff', $this->gym);
    }

    // --- access ------------------------------------------------------------

    public function test_login_reports_role_and_permissions(): void
    {
        $admin = $this->login('admin')->assertOk()->assertJsonPath('user.role', 'admin')->json('user.permissions');
        $staff = $this->login('staff')->assertOk()->assertJsonPath('user.role', 'staff')->json('user.permissions');

        $this->assertEqualsCanonicalizing([...self::STAFF, ...self::ADMIN_ONLY], $admin);
        $this->assertEqualsCanonicalizing(self::STAFF, $staff);
    }

    public function test_every_staff_endpoint_is_closed_to_members_and_guests(): void
    {
        $routes = collect(app('router')->getRoutes())->filter(fn ($r) => str_starts_with($r->uri(), 'api/v1/staff'));
        $this->assertCount(24, $routes);
        $call = fn ($r) => $this->json($r->methods()[0], '/' . preg_replace('/\{\w+\}/', (string) $this->member->id, $r->uri()));

        $routes->each(fn ($r) => $call($r)->assertUnauthorized());

        $this->actAs('member');
        $routes->each(fn ($r) => $call($r)->assertForbidden()->assertJsonPath('code', 'no_access'));
    }

    public function test_staff_cannot_use_admin_only_endpoints(): void
    {
        $this->actAs('staff');

        $this->getJson('/api/v1/staff/team')->assertForbidden()->assertJsonPath('code', 'forbidden');
        $this->getJson('/api/v1/staff/revenue')->assertForbidden();
        $this->postJson("/api/v1/staff/members/{$this->member->id}/password")->assertForbidden();
        $this->getJson('/api/v1/staff/members')->assertOk();
    }

    public function test_a_module_missing_from_the_package_is_closed_even_to_admins(): void
    {
        DB::table('package_modules')->where('module_id', DB::table('modules')->where('name', 'payments')->value('id'))->delete();
        $invoice = $this->makeInvoice($this->member, 1000);
        $this->actAs('admin');

        $this->getJson('/api/v1/staff/payments')->assertForbidden();
        $this->pay($invoice, 100)->assertForbidden();
        $this->assertDatabaseCount('payments', 0);
    }

    public function test_deactivated_staff_lose_access(): void
    {
        $this->actAs('staff');
        User::where('email', 'staff@example.test')->update(['is_active' => 0]);

        $this->getJson('/api/v1/staff/members')->assertForbidden()->assertJsonPath('code', 'no_access');
        $this->getJson('/api/v1/me')->assertForbidden();
    }

    public function test_nothing_of_another_gym_is_visible_or_changeable(): void
    {
        $theirs = $this->makeInvoice($this->stranger, 500);
        $theirPlan = $this->makePlan($this->otherGym);
        $this->insert('attendances', ['user_id' => $this->stranger->id, 'gym_id' => $this->otherGym,
            'role_type' => 'member', 'status' => 'present', 'check_in_at' => now()]);
        $this->actAs('admin');
        $id = $this->stranger->id;

        $this->getJson('/api/v1/staff/members')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $this->member->id);
        $this->getJson('/api/v1/staff/members?search=stranger')->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/staff/members/$id")->assertNotFound();
        $this->postJson("/api/v1/staff/members/$id", $this->form())->assertNotFound();
        $this->postJson("/api/v1/staff/members/$id/password")->assertNotFound();
        $this->getJson('/api/v1/staff/invoices')->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/staff/invoices/$theirs")->assertNotFound();
        $this->pay($theirs, 100)->assertNotFound();
        $this->getJson('/api/v1/staff/attendance')->assertJsonCount(0, 'data.records');
        $this->getJson('/api/v1/staff/people?search=stranger')->assertJsonCount(0, 'data');
        $this->postJson('/api/v1/staff/check-in', ['user_id' => $id])->assertNotFound();
        $this->getJson('/api/v1/staff/plans')->assertJsonCount(0, 'data');
        $this->assign($theirPlan)->assertNotFound();
        $this->getJson('/api/v1/staff/dashboard')->assertJsonPath('data.members', 1)->assertJsonPath('data.unpaid.amount', 0);
        $this->assertSame('Stranger', $this->stranger->fresh()->name);
    }

    // --- members -----------------------------------------------------------

    public function test_a_new_member_gets_a_password_that_works(): void
    {
        $this->actAs('staff');

        $new = $this->postJson('/api/v1/staff/members', $this->form())->assertCreated()->json('data');

        $user = User::withoutGlobalScopes()->find($new['id']);
        $this->assertSame($this->gym, (int) $user->gym_id);
        $this->assertTrue($user->isMember());
        $this->assertFalse(Hash::check('password', $user->password));
        $this->login('new', $new['password'])->assertOk()->assertJsonPath('user.role', 'member');
    }

    public function test_member_form_is_validated_and_cannot_set_other_fields(): void
    {
        $this->actAs('staff');

        $this->postJson('/api/v1/staff/members', ['email' => 'member@example.test', 'phone_number' => 'abc'])
            ->assertStatus(422)->assertJsonValidationErrors(['name', 'email', 'phone_number']);

        $this->postJson("/api/v1/staff/members/{$this->member->id}", $this->form() + [
            'gym_id' => $this->otherGym, 'password' => 'hacked', 'is_active' => 0,
        ])->assertOk();

        $member = $this->member->fresh();
        $this->assertSame('New Person', $member->name);
        $this->assertSame($this->gym, (int) $member->gym_id);
        $this->assertTrue(Hash::check('password', $member->password));
        $this->assertSame(1, (int) $member->is_active);
    }

    public function test_staff_accounts_cannot_be_edited_as_members(): void
    {
        $admin = User::where('email', 'admin@example.test')->value('id');
        $this->actAs('staff');

        $this->postJson("/api/v1/staff/members/$admin", $this->form())->assertNotFound();
        $this->getJson("/api/v1/staff/members/$admin")->assertNotFound();
    }

    public function test_the_package_member_limit_applies(): void
    {
        DB::table('packages')->update(['max_members' => 1]);
        $this->actAs('admin');

        $this->postJson('/api/v1/staff/members', $this->form())->assertStatus(422)->assertJsonPath('code', 'member_limit');
    }

    public function test_reset_password_signs_the_member_out(): void
    {
        $token = $this->login('member')->json('token');
        $this->actAs('admin');
        $password = $this->postJson("/api/v1/staff/members/{$this->member->id}/password")->assertOk()->json('data.password');

        $this->fresh();
        $this->withToken($token)->getJson('/api/v1/me')->assertUnauthorized();
        $this->login('member')->assertStatus(422);
        $this->login('member', $password)->assertOk();
    }

    public function test_members_are_filtered_by_plan(): void
    {
        $option = $this->makePlan($this->gym);
        $soon = $this->makeUser('member', $this->gym, 'soon');
        $gone = $this->makeUser('member', $this->gym, 'gone');
        $this->membership($this->member, $option, 'active', 40);
        $this->membership($soon, $option, 'active', 3);
        $this->membership($gone, $option, 'active', -3);
        $this->actAs('staff');

        $names = fn ($plan) => collect($this->getJson("/api/v1/staff/members?plan=$plan")->assertOk()->json('data'))->pluck('name')->all();
        $this->assertEqualsCanonicalizing(['Member', 'Soon'], $names('active'));
        $this->assertSame(['Soon'], $names('expiring'));
        $this->assertSame(['Gone'], $names('inactive'));
        $this->getJson('/api/v1/staff/members?limit=2')->assertJsonCount(2, 'data')->assertJsonPath('has_more', true);
        $this->getJson('/api/v1/staff/members?limit=3')->assertJsonPath('has_more', false);
    }

    // --- plans -------------------------------------------------------------

    public function test_first_plan_starts_today_with_an_invoice(): void
    {
        $option = $this->makePlan($this->gym);
        $this->actAs('staff');

        $this->assign($option)->assertOk()->assertJsonPath('data.status', 'active');

        $this->getJson("/api/v1/staff/members/{$this->member->id}")->assertOk()
            ->assertJsonPath('data.membership.status', 'active')
            ->assertJsonPath('data.membership.start_date', now()->toDateString())
            ->assertJsonPath('data.membership.expiry_date', now()->addMonth()->subDay()->toDateString())
            ->assertJsonPath('data.due.amount', 1500)
            ->assertJsonCount(1, 'data.invoices');
        $this->assertDatabaseHas('invoice_details', ['name' => 'Gold (Monthly)', 'amount' => 1500, 'gym_id' => $this->gym]);
    }

    public function test_renewing_early_waits_for_the_running_plan(): void
    {
        $option = $this->makePlan($this->gym);
        $this->membership($this->member, $option, 'active', 10);
        $this->actAs('staff');

        $this->assign($option)->assertOk()->assertJsonPath('data.status', 'upcoming');
        $this->assertSame(
            now()->addDays(11)->toDateString(),
            substr(DB::table('user_memberships')->where('membership_status', 'upcoming')->value('membership_start_date'), 0, 10)
        );

        $this->assign($option)->assertStatus(422)->assertJsonPath('code', 'plan_waiting');
        $this->assertDatabaseCount('invoices', 1);
    }

    public function test_a_plan_that_ran_out_is_replaced_from_today(): void
    {
        $option = $this->makePlan($this->gym);
        $old = $this->membership($this->member, $option, 'active', -5);
        $this->actAs('staff');

        $this->assign($option)->assertOk()->assertJsonPath('data.status', 'active');
        $this->assertDatabaseHas('user_memberships', ['id' => $old, 'membership_status' => 'expired']);
    }

    public function test_the_same_request_sent_twice_adds_one_plan(): void
    {
        $option = $this->makePlan($this->gym);
        $this->actAs('staff');
        $id = (string) Str::uuid();

        $first = $this->assign($option, $id)->assertOk()->json();
        $this->assertSame($first, $this->assign($option, $id)->assertOk()->json());
        $this->assertDatabaseCount('user_memberships', 1);
    }

    // --- payments ----------------------------------------------------------

    public function test_payments_update_the_invoice(): void
    {
        $invoice = $this->makeInvoice($this->member, 1000);
        $this->actAs('staff');

        $this->pay($invoice, 400)->assertOk()->assertJsonPath('data.invoice_status', 'partially_paid');
        $this->pay($invoice, 600.01)->assertStatus(422)->assertJsonValidationErrors('amount');
        $this->pay($invoice, 600)->assertOk()->assertJsonPath('data.invoice_status', 'paid');
        $this->pay($invoice, 1)->assertStatus(422)->assertJsonPath('code', 'nothing_due');

        $this->getJson("/api/v1/staff/invoices/$invoice")->assertJsonPath('data.due.amount', 0)
            ->assertJsonCount(2, 'data.payments')->assertJsonPath('data.member', 'Member');
        $this->getJson('/api/v1/staff/payments')->assertJsonCount(2, 'data')->assertJsonPath('data.0.member', 'Member');
        $this->getJson('/api/v1/staff/dashboard')->assertJsonPath('data.month_revenue.amount', 1000);
    }

    public function test_the_same_payment_sent_twice_is_recorded_once(): void
    {
        $invoice = $this->makeInvoice($this->member, 1000);
        $this->actAs('staff');
        $id = (string) Str::uuid();

        $this->pay($invoice, 100, $id)->assertOk();
        $this->pay($invoice, 100, $id)->assertOk();

        $this->assertDatabaseCount('payments', 1);
    }

    public function test_bad_payments_are_rejected(): void
    {
        $invoice = $this->makeInvoice($this->member, 1000);
        $this->actAs('staff');

        foreach ([['amount' => 0], ['amount' => -5], ['amount' => 1.234], ['mode' => 'gold'],
            ['paid_on' => now()->addDay()->toDateString()], ['request_id' => null]] as $bad) {
            $this->postJson("/api/v1/staff/invoices/$invoice/payments", $bad + $this->payment(100))->assertStatus(422);
        }
        $this->assertDatabaseCount('payments', 0);
    }

    public function test_revenue_counts_completed_payments_by_month(): void
    {
        $this->travelTo(now()->setDate(2026, 6, 15));
        foreach ([[1, 'completed', 100], [6, 'completed', 50], [6, 'pending', 999]] as [$month, $status, $amount]) {
            $this->insert('payments', ['user_id' => $this->member->id, 'amount_paid' => $amount, 'status' => $status,
                'payment_date' => "2026-0$month-10 10:00:00", 'gym_id' => $this->gym]);
        }
        $this->actAs('admin');

        $this->getJson('/api/v1/staff/revenue')->assertOk()->assertJsonPath('data.total.amount', 150)
            ->assertJsonPath('data.months.0.amount', 100)->assertJsonPath('data.months.5.amount', 50)
            ->assertJsonCount(12, 'data.months');
    }

    // --- attendance and messages -------------------------------------------

    public function test_check_in_is_recorded_once_and_warns_about_the_plan(): void
    {
        $this->membership($this->member, $this->makePlan($this->gym), 'active', -2);
        $this->makeInvoice($this->member, 300);
        $this->actAs('staff');

        $this->getJson('/api/v1/staff/people?search=Memb')->assertJsonPath('data.0.id', $this->member->id);
        $this->checkIn()->assertOk()->assertJsonPath('data.repeated', false)
            ->assertJsonPath('data.membership.status', 'expired')->assertJsonPath('data.due.amount', 300);
        $this->checkIn()->assertOk()->assertJsonPath('data.repeated', true);

        $this->getJson('/api/v1/staff/attendance')->assertJsonPath('data.members', 1)->assertJsonCount(1, 'data.records');
        $this->travel(6)->minutes();
        $this->checkIn()->assertJsonPath('data.repeated', false);
    }

    public function test_message_reaches_members_and_is_emailed_once(): void
    {
        Mail::fake();
        $this->actAs('staff');
        $message = ['subject' => 'Holiday', 'body' => "Closed <b>\nSunday", 'to' => 'members', 'request_id' => (string) Str::uuid()];

        $this->postJson('/api/v1/staff/messages', $message)->assertOk();
        $this->postJson('/api/v1/staff/messages', $message)->assertOk();
        Mail::assertQueuedCount(1);
        Mail::assertQueued(MessageMail::class, fn ($m) => $m->hasTo('member@example.test'));
        $this->getJson('/api/v1/staff/messages')->assertJsonCount(1, 'data')->assertJsonPath('data.0.to', 'members');

        $this->actAs('member');
        $this->getJson('/api/v1/member/messages')->assertJsonCount(1, 'data')->assertJsonPath('data.0.subject', 'Holiday');
    }

    public function test_team_classes_and_plans_load(): void
    {
        $this->makePlan($this->gym);
        $this->insert('activity_classes', ['name' => 'Yoga', 'duration' => 60, 'is_active' => 1, 'gym_id' => $this->gym]);
        $this->actAs('admin');

        $this->getJson('/api/v1/staff/team')->assertOk()->assertJsonCount(2, 'data');
        $this->getJson('/api/v1/staff/classes')->assertOk()->assertJsonPath('data.0.name', 'Yoga');
        $this->getJson('/api/v1/staff/plans')->assertOk()->assertJsonPath('data.0.options.0.frequency', 'Monthly')
            ->assertJsonPath('data.0.options.0.price.formatted', '₹1,500.00');
    }

    // --- exercises ---------------------------------------------------------

    public function test_exercises_reach_every_role_of_the_gym_only(): void
    {
        $this->insert('exercises', $this->exercise('Hidden') + ['is_active' => 0, 'gym_id' => $this->gym]);
        $this->insert('exercises', $this->exercise('Foreign') + ['is_active' => 1, 'gym_id' => $this->otherGym]);
        $this->getJson('/api/v1/exercises')->assertUnauthorized();

        $this->actAs('admin');
        $new = ['secondary_muscles' => ['quads', 'glutes'], 'steps' => ['Push', 'Rest'],
            'request_id' => (string) Str::uuid()] + $this->exercise('Sled Push');
        $id = $this->postJson('/api/v1/staff/exercises', $new)->assertOk()->json('data.id');
        // The same request again, as after a lost connection.
        $this->postJson('/api/v1/staff/exercises', $new)->assertOk()->assertJsonPath('data.id', $id);
        $this->getJson('/api/v1/staff/exercises?search=sled')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/staff/exercises')->assertJsonCount(2, 'data');

        foreach (['member', 'staff', 'admin'] as $who) {
            $this->actAs($who);
            $this->getJson('/api/v1/exercises')->assertOk()->assertJsonCount(1, 'data')
                ->assertJsonPath('data.0.name', 'Sled Push')->assertJsonPath('data.0.steps', ['Push', 'Rest'])
                // The main muscle is dropped from the others.
                ->assertJsonPath('data.0.secondary', ['glutes']);
        }

        $this->actAs('staff');
        $this->postJson("/api/v1/staff/exercises/$id", $this->exercise('Mine'))->assertForbidden();
        $this->postJson("/api/v1/staff/exercises/$id/delete")->assertForbidden();
    }

    public function test_exercises_are_checked_edited_and_deleted_within_the_gym(): void
    {
        $id = $this->insert('exercises', $this->exercise('Sled Push') + ['is_active' => 1, 'gym_id' => $this->gym]);
        $foreign = $this->insert('exercises', $this->exercise('Foreign') + ['is_active' => 1, 'gym_id' => $this->otherGym]);
        $this->actAs('admin');
        $add = fn ($data) => $this->postJson('/api/v1/staff/exercises', $data + ['request_id' => (string) Str::uuid()]);

        $add($this->exercise('Sled Push'))->assertStatus(422)->assertJsonValidationErrors('name');
        $add(['muscle' => 'tail'] + $this->exercise('Other'))->assertStatus(422)->assertJsonValidationErrors('muscle');
        $add($this->exercise('Foreign'))->assertOk();

        $this->postJson("/api/v1/staff/exercises/$id", $this->exercise('Sled Push') + ['is_active' => false])->assertOk();
        $this->postJson("/api/v1/staff/exercises/$foreign", $this->exercise('Taken over'))->assertNotFound();
        $this->postJson("/api/v1/staff/exercises/$foreign/delete")->assertOk();
        $this->postJson("/api/v1/staff/exercises/$id/delete")->assertOk();
        $this->assertDatabaseMissing('exercises', ['id' => $id]);
        $this->assertDatabaseHas('exercises', ['id' => $foreign, 'name' => 'Foreign']);
    }

    public function test_the_web_form_saves_and_respects_the_role(): void
    {
        $sign = function (string $who) {
            $this->fresh();
            $user = User::where('email', "$who@example.test")->first();
            $this->actingAs($user);
            MobileAccess::enter($user);
        };
        $fill = fn ($form) => $form->set('name', 'Sled Push')->set('muscle', 'quads')->set('equipment', 'Other')
            ->set('steps', "Push\n\n  Rest  \n")->call('save');

        $sign('staff');
        $fill(Livewire::test(CreateEditExercise::class))->assertForbidden();
        Livewire::test(ExerciseLibrary::class)->call('deleteExercise', ['exercise_id' => 1])->assertForbidden();

        $sign('admin');
        Livewire::test(CreateEditExercise::class)->call('save')->assertHasErrors(['name', 'muscle', 'equipment']);
        $fill(Livewire::test(CreateEditExercise::class))->assertHasNoErrors()->assertRedirect(route('exercises.index', ['muscle' => 'quads']));
        $row = Exercise::sole();
        $this->assertSame([$this->gym, ['Push', 'Rest']], [$row->gym_id, $row->steps]);

        Livewire::test(CreateEditExercise::class, ['exerciseId' => $row->id])->assertSet('steps', "Push\nRest")
            ->set('name', 'Heavy Sled Push')->call('save')->assertHasNoErrors();
        Livewire::test(ExerciseLibrary::class)->set('muscle', 'quads')->assertSee('Heavy Sled Push')
            ->call('deleteExercise', ['exercise_id' => $row->id]);
        $this->assertSame(0, Exercise::count());
    }

    public function test_the_library_separates_what_the_app_has_from_what_it_lacks(): void
    {
        $enter = function (string $who) {
            $this->fresh();
            $user = User::where('email', "$who@example.test")->first();
            $this->actingAs($user);
            MobileAccess::enter($user);
        };
        $state = fn ($name) => ExerciseCatalog::library()->where('name', $name)->pluck('state')->all();

        // Every entry has to be valid as it stands, and new to the app.
        foreach (ExerciseCatalog::suggestions() as $e) {
            $this->assertFalse(ExerciseCatalog::isBuiltIn($e['name']), $e['name']);
            $this->assertTrue(validator(['secondary_muscles' => $e['secondary']] + $e, Exercise::rules($this->gym))->passes(), $e['name']);
        }
        $this->assertSame([], array_diff(array_column(ExerciseCatalog::builtIn(), 'art'), Exercise::arts()));

        $enter('staff');
        Livewire::test(ExerciseLibrary::class)->call('add', 'Plank')->assertForbidden();

        $enter('admin');
        $page = Livewire::test(ExerciseLibrary::class)->assertSee('Chest')->call('open', 'abdomen')->assertSee('Plank');
        $this->assertSame([ExerciseCatalog::MISSING], $state('Plank'));
        $page->call('add', 'Plank')->call('add', 'Plank');
        $this->assertSame(1, Exercise::count());
        $this->assertSame([ExerciseCatalog::IN_APP], $state('Plank'));
        $page->call('toggle', Exercise::sole()->id);
        $this->assertSame([ExerciseCatalog::HIDDEN], $state('Plank'));
        $page->call('add', 'Not a suggestion')->assertNotFound();

        $page = Livewire::test(ExerciseLibrary::class)->set('search', 'bench press')->set('show', 'in')
            ->assertSee('Barbell Bench Press')->assertDontSee('Pause Bench Press');
        $page->set('show', '')->set('search', 'zzz')->assertSee('Create "zzz"');

        Livewire::test(CreateEditExercise::class)->set('name', 'push up')->set('muscle', 'chest')
            ->set('equipment', 'Bodyweight')->call('save')->assertHasErrors('name');
    }

    public function test_an_exercise_can_have_a_drawing_or_its_own_gif(): void
    {
        Storage::fake('private');
        $enter = function (string $who) {
            $this->fresh();
            $user = User::where('email', "$who@example.test")->first();
            $this->actingAs($user);
            MobileAccess::enter($user);
        };
        $enter('admin');

        $form = fn ($id = null) => Livewire::test(CreateEditExercise::class, ['exerciseId' => $id]);
        $form()->set('name', 'Sled Push')->set('muscle', 'quads')->set('equipment', 'Other')
            ->set('art', '../../.env')->call('save')->assertHasErrors('art')
            ->set('art', 'ab-wheel')->call('save')->assertHasNoErrors();
        $row = Exercise::sole();
        $this->assertSame('ab-wheel', $row->art);

        $form($row->id)->set('upload', UploadedFile::fake()->create('page.html', 5, 'text/html'))->assertHasErrors('upload');
        $form($row->id)->set('upload', UploadedFile::fake()->image('big.gif')->size(3000))->assertHasErrors('upload');
        $form($row->id)->set('upload', UploadedFile::fake()->image('sled.gif'))->call('save')->assertHasNoErrors();
        $first = $row->fresh()->media_path;
        Storage::disk('private')->assertExists($first);
        $this->get(route('exercises.media', $row))->assertOk()->assertHeader('content-type', 'image/gif');

        $this->actAs('member');
        $this->getJson('/api/v1/exercises')->assertJsonPath('data.0.art', 'ab-wheel')
            ->assertJsonPath('data.0.media', basename($first));
        $gif = $this->getJson("/api/v1/exercises/{$row->id}/media")->assertOk()->json('data.base64');
        $this->assertStringStartsWith('GIF', base64_decode($gif));
        $this->actAs('stranger');
        $this->getJson("/api/v1/exercises/{$row->id}/media")->assertNotFound();

        // Editing in the app leaves the file alone, a new upload replaces it.
        $this->actAs('admin');
        $this->postJson("/api/v1/staff/exercises/{$row->id}", $this->exercise('Sled') + ['art' => null])->assertOk();
        $this->assertSame([null, $first], [$row->fresh()->art, $row->fresh()->media_path]);
        $enter('admin');
        $form($row->id)->set('upload', UploadedFile::fake()->image('new.gif'))->call('save');
        Storage::disk('private')->assertMissing($first);
        $second = $row->fresh()->media_path;
        $form($row->id)->call('removeUpload')->call('save');
        $this->assertNull($row->fresh()->media_path);
        Storage::disk('private')->assertMissing($second);
    }

    // --- helpers -----------------------------------------------------------

    // --- web and nightly jobs ----------------------------------------------

    public function test_a_member_added_on_the_web_gets_a_random_password_shown_once(): void
    {
        $admin = User::where('email', 'admin@example.test')->first();
        $this->actingAs($admin);
        MobileAccess::enter($admin);

        foreach (['save', 'savePersonalDetails'] as $i => $action) {
            Livewire::test(CreateEditMember::class)->set('fullName', "New $i")->set('email', "new$i@example.test")
                ->set('phoneNumber', "987654321$i")->set('dateOfBirth', '2000-01-01')->set('gender', 'male')
                ->call($action)->assertHasNoErrors();

            $user = User::where('email', "new$i@example.test")->firstOrFail();
            $login = session('new_login');
            $this->assertFalse(Hash::check('password', $user->password));
            $this->assertTrue(Hash::check($login['password'], $user->password));
            $this->assertSame($user->email, $login['email']);
        }
        $this->insert('global_settings', ['app_name' => 'Trainzy']);
        $this->get(route('exercises.index'))->assertOk()->assertSee($login['password']);
    }

    public function test_fields_left_empty_and_every_payment_mode_can_be_saved(): void
    {
        $admin = User::where('email', 'admin@example.test')->first();
        $this->actingAs($admin);
        MobileAccess::enter($admin);

        // A cleared form field arrives as '', which MySQL refuses for a date.
        Livewire::test(CreateEditMember::class)->set('fullName', 'Empty')->set('email', 'empty@example.test')
            ->set('phoneNumber', '9876543210')->set('dateOfBirth', '')->set('gender', '')
            ->call('savePersonalDetails')->assertHasNoErrors();
        $this->assertDatabaseHas('users', ['email' => 'empty@example.test', 'date_of_birth' => null, 'gender' => null]);

        foreach (array_keys(trans('finance.payments.methods')) as $mode) {
            $this->insert('payments', $this->fill('payments', ['user_id' => $this->member->id, 'payment_mode' => $mode,
                'amount_paid' => 1, 'invoice_id' => $this->makeInvoice($this->member, 1)]));
            $this->assertDatabaseHas('payments', ['payment_mode' => $mode]);
        }
    }

    public function test_private_files_open_only_for_their_owner_and_allowed_staff(): void
    {
        Storage::fake('private');
        $staff = User::where('email', 'staff@example.test')->first();
        $add = function (string $table, User $owner, string $path, string $body = 'x') {
            Storage::disk('private')->put($path, $body);
            $this->insert($table, $this->fill($table, ['user_id' => $owner->id, 'gym_id' => $owner->gym_id,
                'file_path' => $path, 'file_name' => basename($path)]));
        };
        $add('documents', $this->member, 'documents/member/1/id.txt');
        $add('progress_photos', $this->member, 'progress-photos/1/a.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='));
        $add('documents', $staff, 'documents/staff/2/contract.html', '<html><script>1</script></html>');
        Storage::disk('private')->put('exercises/1/loose.gif', 'x');
        $this->makeUser('member', $this->gym, 'other');

        $status = function (string $who, string $path) {
            $this->fresh();
            $user = User::withoutGlobalScopes()->where('email', "$who@example.test")->first();
            $this->actingAs($user);
            MobileAccess::enter($user);

            return $this->get("/private-files/$path");
        };

        foreach (['documents/member/1/id.txt', 'progress-photos/1/a.png'] as $path) {
            foreach (['member' => 200, 'staff' => 200, 'admin' => 200, 'other' => 404, 'stranger' => 404] as $who => $code) {
                $status($who, $path)->assertStatus($code);
            }
        }
        $this->assertStringStartsWith('inline', $status('member', 'progress-photos/1/a.png')->headers->get('Content-Disposition'));

        // Staff files need view_staff, which only the admin has here.
        $contract = 'documents/staff/2/contract.html';
        foreach (['staff' => 200, 'admin' => 200, 'member' => 404] as $who => $code) {
            $status($who, $contract)->assertStatus($code);
        }
        $this->assertStringStartsWith('attachment', $status('admin', $contract)->headers->get('Content-Disposition'));
        $colleague = $this->makeUser('staff', $this->gym, 'colleague');
        $status('colleague', $contract)->assertNotFound();
        $status('admin', 'exercises/1/loose.gif')->assertNotFound();

        $this->fresh();
        $this->get("/private-files/$contract")->assertRedirect(route('login'));
    }

    public function test_only_packages_that_ran_out_expire(): void
    {
        $this->artisan('app:expire-active-packages')->assertFailed();

        $package = fn (string $type) => $this->insert('packages', $this->fill('packages', ['package_type' => $type]));
        [$default, $standard, $trial] = [$package('default'), $package('standard'), $package('trial')];
        DB::table('gym_package_subscriptions')->delete();
        $add = fn (int $gym, int $package, $ends) => $this->insert('gym_package_subscriptions', $this->fill('gym_package_subscriptions',
            ['gym_id' => $gym, 'package_id' => $package, 'is_active' => 1, 'starts_on' => now()->subMonth(), 'ends_on' => $ends]));
        $third = $this->makeGym('Third');
        DB::table('gym_package_subscriptions')->where('gym_id', $third)->delete();

        $paid = $add($this->gym, $standard, now()->addWeek());
        $over = $add($this->otherGym, $trial, now()->subDay());
        $old = $add($third, $standard, now()->subDay());
        $next = $add($third, $standard, now()->addMonth());
        cache()->put("active_package_subscription_{$this->otherGym}", 'stale');

        $this->artisan('app:expire-active-packages')->assertSuccessful();
        $this->artisan('app:expire-active-packages')->assertSuccessful();

        $active = fn (int $gym) => DB::table('gym_package_subscriptions')->where('gym_id', $gym)->where('is_active', 1)->pluck('package_id', 'id')->all();
        $this->assertSame([$paid => $standard], $active($this->gym));
        $this->assertSame([$default], array_values($active($this->otherGym)));
        $this->assertSame([$next => $standard], $active($third));
        $this->assertNull(cache()->get("active_package_subscription_{$this->otherGym}"));
    }

    public function test_auto_renewal_writes_one_unpaid_invoice_and_skips_cancelled_plans(): void
    {
        Notification::fake();
        $option = $this->makePlan($this->gym);
        $due = ['auto_renewal' => 1, 'next_renewal_date' => now()->toDateString()];
        $running = $this->membership($this->member, $option, 'active', -1);
        $cancelled = $this->membership($this->makeUser('member', $this->gym, 'other'), $option, 'cancelled', -1);
        DB::table('user_memberships')->whereIn('id', [$running, $cancelled])->update($due);

        $this->artisan('app:renew-memberships')->assertSuccessful();
        $this->artisan('app:renew-memberships')->assertSuccessful();

        $new = DB::table('user_memberships')->where('parent_membership_id', $running)->sole();
        $this->assertSame('active', $new->membership_status);
        $this->assertDatabaseHas('user_memberships', ['id' => $running, 'membership_status' => 'expired']);
        $this->assertDatabaseHas('user_memberships', ['id' => $cancelled, 'membership_status' => 'cancelled']);
        $this->assertDatabaseCount('user_memberships', 3);

        $invoice = DB::table('invoices')->sole();
        $this->assertSame([$this->member->id, $new->id, $this->gym, 'unpaid', 1500.0],
            [$invoice->user_id, $invoice->user_membership_id, $invoice->gym_id, $invoice->status, (float) $invoice->total_amount]);
        $this->assertSame($this->gym, DB::table('invoice_details')->sole()->gym_id);
        $this->assertSame($new->id, DB::table('users')->where('id', $this->member->id)->value('latest_membership_id'));
        Notification::assertSentToTimes($this->member, MembershipRenewed::class, 1);
    }

    private function login(string $who, string $password = 'password')
    {
        $this->fresh();

        return $this->postJson('/api/v1/login', ['email' => "$who@example.test", 'password' => $password]);
    }

    /** Real requests start with no resolved user and no session. */
    private function fresh(): void
    {
        $this->app['auth']->forgetGuards();
        session()->flush();
    }

    private function actAs(string $who): void
    {
        $token = $this->login($who)->assertOk()->json('token');
        $this->fresh();
        $this->withToken($token);
    }

    private function assign(int $option, ?string $id = null)
    {
        return $this->postJson("/api/v1/staff/members/{$this->member->id}/plan", [
            'option_id' => $option, 'request_id' => $id ?? (string) Str::uuid(),
        ]);
    }

    private function payment(float $amount): array
    {
        return ['amount' => $amount, 'mode' => 'cash', 'paid_on' => now()->toDateString(), 'request_id' => (string) Str::uuid()];
    }

    private function pay(int $invoice, float $amount, ?string $id = null)
    {
        return $this->postJson("/api/v1/staff/invoices/$invoice/payments",
            array_filter(['request_id' => $id]) + $this->payment($amount));
    }

    private function checkIn()
    {
        return $this->postJson('/api/v1/staff/check-in', ['user_id' => $this->member->id]);
    }

    private function exercise(string $name): array
    {
        return ['name' => $name, 'muscle' => 'quads', 'equipment' => 'Other', 'difficulty' => 'Beginner'];
    }

    private function form(): array
    {
        return ['name' => 'New Person', 'email' => 'new@example.test', 'phone_number' => '9876543210'];
    }

    private function insert(string $table, array $row): int
    {
        return DB::table($table)->insertGetId($row + ['created_at' => now(), 'updated_at' => now()]);
    }

    private function makeGym(string $name): int
    {
        $gym = $this->insert('gyms', ['name' => $name, 'slug' => str($name)->slug()]);
        $currency = $this->insert('currencies', ['name' => $name, 'symbol' => '₹', 'code' => 'INR',
            'decimal_places' => 2, 'decimal_point' => '.', 'thousands_separator' => ',', 'gym_id' => $gym]);
        DB::table('gyms')->where('id', $gym)->update(['currency_id' => $currency]);

        $package = $this->insert('packages', $this->fill('packages', ['max_members' => 100, 'max_staff' => 100]));
        foreach (self::MODULES as $module) {
            $id = DB::table('modules')->where('name', $module)->value('id')
                ?? $this->insert('modules', $this->fill('modules', ['name' => $module, 'status' => 'active']));
            $this->insert('package_modules', ['package_id' => $package, 'module_id' => $id]);
        }
        $this->insert('gym_package_subscriptions', $this->fill('gym_package_subscriptions', [
            'gym_id' => $gym, 'package_id' => $package, 'is_active' => 1, 'starts_on' => now()->subDay(), 'ends_on' => null,
        ]));

        foreach (['admin' => [...self::STAFF, ...self::ADMIN_ONLY], 'staff' => self::STAFF, 'member' => []] as $role => $permissions) {
            foreach ($permissions as $permission) {
                Permission::firstOrCreate(['name' => $permission], ['display_name' => $permission]);
            }
            Role::firstOrCreate(['name' => "$role-$gym", 'guard_name' => 'web'], ['display_name' => ucfirst($role)])
                ->syncPermissions($permissions);
        }

        return $gym;
    }

    /** Adds a harmless value for every required column that $row leaves out. */
    private function fill(string $table, array $row): array
    {
        foreach (Schema::getColumns($table) as $c) {
            if (!$c['nullable'] && !$c['auto_increment'] && $c['default'] === null && !array_key_exists($c['name'], $row)) {
                $row[$c['name']] = match (true) {
                    (bool) preg_match('/char|text/', $c['type_name']) => $table . '-' . Str::random(5),
                    (bool) preg_match('/date|time/', $c['type_name']) => now()->toDateString(),
                    default => 1,
                };
            }
        }

        return $row;
    }

    private function makeUser(string $role, int $gym, ?string $name = null): User
    {
        $name ??= $role;
        $user = User::create(['name' => ucfirst($name), 'email' => "$name@example.test",
            'password' => Hash::make('password'), 'is_active' => 1, 'gym_id' => $gym]);

        return $user->assignRole("$role-$gym");
    }

    private function makeInvoice(User $user, float $total): int
    {
        return $this->insert('invoices', ['user_id' => $user->id, 'invoice_date' => now()->toDateString(),
            'due_date' => now()->toDateString(), 'invoice_prefix' => 'INV-', 'invoice_number' => '001', 'status' => 'unpaid',
            'sub_total' => $total, 'discount_value' => 0, 'discount_amount' => 0, 'total_amount' => $total, 'gym_id' => $user->gym_id]);
    }

    /** Returns the id of its monthly price option. */
    private function makePlan(int $gym): int
    {
        $plan = $this->insert('memberships', ['name' => 'Gold', 'is_active' => 1, 'gym_id' => $gym]);
        $monthly = DB::table('frequencies')->where('slug', 'monthly')->value('id')
            ?? $this->insert('frequencies', ['name' => 'Monthly', 'slug' => 'monthly']);

        return $this->insert('membership_frequencies', ['membership_id' => $plan, 'frequency_id' => $monthly, 'price' => 1500, 'gym_id' => $gym]);
    }

    private function membership(User $user, int $option, string $status, int $daysLeft): int
    {
        return $this->insert('user_memberships', ['user_id' => $user->id,
            'membership_id' => DB::table('membership_frequencies')->where('id', $option)->value('membership_id'),
            'membership_frequency_id' => $option, 'membership_status' => $status,
            'membership_start_date' => now()->addDays($daysLeft - 29)->toDateString(),
            'membership_expiry_date' => now()->addDays($daysLeft)->toDateString(), 'gym_id' => $user->gym_id]);
    }
}
