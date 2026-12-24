<?php

namespace Tests\Feature;

use App\Livewire;
use App\Models\{ActivityClass, Invoice, Membership, MembershipFrequency, Message, Payment, Product, Service, StaffType, Tax, User};
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\DemoAccountSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Livewire\Livewire as Page;
use Tests\TestCase;

/** Saves something through every main form, with the demo's own sample data. */
class DemoActionsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->app['env'] = 'demo';
        $this->seed(DatabaseSeeder::class);
        $this->app['env'] = 'testing';
        $this->signInAs('admin');
    }

    private function signInAs(string $who): User
    {
        $user = User::withoutGlobalScopes()->where('email', "$who@example.com")->firstOrFail();
        $this->actingAs($user);

        return $user;
    }

    public function test_every_role_can_sign_in(): void
    {
        foreach (['admin' => '/dashboard', 'staff' => '/dashboard', 'member' => '/profile'] as $who => $page) {
            auth('web')->logout();
            $this->app['auth']->forgetGuards();
            session()->flush();
            $this->post('/login', ['email' => "$who@example.com", 'password' => DemoAccountSeeder::PASSWORD]);
            $this->assertSame("$who@example.com", auth('web')->user()?->email);
            $this->followingRedirects()->get('/dashboard')->assertOk();
            $this->assertStringEndsWith($page, url()->current());
        }
    }

    public function test_services_classes_and_plans(): void
    {
        Page::test(Livewire\Service\CreateEditService::class)->set('name', 'Demo sauna')->call('save')->assertHasNoErrors();
        $service = Service::where('name', 'Demo sauna')->firstOrFail();
        Page::test(Livewire\ActivityClass\CreateEditActivityClass::class)
            ->set('name', 'Demo class')->set('duration', 45)->call('save')->assertHasNoErrors();
        $class = ActivityClass::where('name', 'Demo class')->firstOrFail();

        Page::test(Livewire\Membership\CreateEditMembership::class)
            ->set('name', 'Demo plan')->set('tagline', 'Try it')->set('description', 'A plan')
            ->set('frequencies', [['id' => MembershipFrequency::firstOrFail()->frequency_id, 'price' => 500]])
            ->set('services', [$service->id])->set('activityClasses', [$class->id])
            ->call('save')->assertHasNoErrors();
        $this->assertTrue(Membership::where('name', 'Demo plan')->exists());

        Page::test(Livewire\Service\CreateEditService::class, ['serviceId' => $service->id])
            ->set('name', 'Demo pool')->call('save')->assertHasNoErrors();
        $this->assertSame('Demo pool', $service->fresh()->name);
    }

    public function test_member_and_staff(): void
    {
        Page::test(Livewire\Member\CreateEditMember::class)
            ->set('fullName', 'Demo Person')->set('email', 'new@example.com')->set('phoneNumber', '9876543210')
            ->set('gender', 'male')->call('save')->assertHasNoErrors();
        $member = User::where('email', 'new@example.com')->firstOrFail();
        $this->assertTrue($member->hasRole('member-' . $member->gym_id));

        Page::test(Livewire\Staff\CreateEditStaff::class)
            ->set('name', 'Demo Trainer')->set('email', 'trainer@example.com')->set('phone_number', '9876543211')
            ->set('password', 'Demo-pass-123')->set('password_confirmation', 'Demo-pass-123')
            ->set('staff_type_id', StaffType::firstOrFail()->id)->set('date_of_joining', today()->toDateString())
            ->call('save')->assertHasNoErrors();
        $this->assertTrue(User::where('email', 'trainer@example.com')->exists());
    }

    public function test_invoice_and_payment(): void
    {
        $member = User::where('email', 'member@example.com')->firstOrFail();
        $before = Invoice::max('id');
        Page::test(Livewire\Invoice\CreateEditInvoice::class, ['fromAdd' => true])
            ->set('selectedUserId', $member->id)->call('addProduct', Product::firstOrFail()->id)
            ->call('save')->assertHasNoErrors();
        $invoice = Invoice::where('id', '>', $before)->firstOrFail();
        $this->assertGreaterThan(0, $invoice->total_amount);

        Page::test(Livewire\Payment\CreateEditPayment::class)
            ->set('selectedUserId', $member->id)->set('selectedInvoiceId', $invoice->id)
            ->set('amount_paid', (float) $invoice->total_amount)->set('payment_date', now()->format('Y-m-d'))
            ->set('payment_mode', 'cash')->call('save')->assertHasNoErrors();
        $this->assertSame('paid', $invoice->fresh()->status);
        $this->assertTrue(Payment::where('invoice_id', $invoice->id)->exists());
    }

    public function test_message_and_attendance(): void
    {
        Page::test(Livewire\Messages\CreateEditMessage::class)
            ->set('message.subject', 'Demo hello')->set('message.body', 'Welcome')->set('message.recipient_type', 'members')
            ->call('save')->assertHasNoErrors();
        $this->assertTrue(Message::where('subject', 'Demo hello')->exists());

        $member = User::where('email', 'member@example.com')->firstOrFail();
        Page::test(Livewire\Attendance\LiveScanner::class)->call('selectManualUser', $member->id)
            ->assertSet('scanResult.status', fn ($status) => in_array($status, ['success', 'warning']));
        $this->assertDatabaseHas('attendances', ['user_id' => $member->id, 'gym_id' => $member->gym_id]);
    }

    public function test_settings_and_exercises(): void
    {
        Page::test(Livewire\Settings\Tax\CreateEditTax::class)
            ->set('tax_name', 'Demo tax')->set('tax_percent', 5)->call('save')->assertHasNoErrors();
        $this->assertTrue(Tax::where('tax_name', 'Demo tax')->exists());
        Page::test(Livewire\Settings\Product\CreateEditProduct::class)
            ->set('name', 'Demo bottle')->set('product_code', 'DEMO-1')->set('price', 99)->set('quantity', 5)
            ->call('store')->assertHasNoErrors();
        $this->assertTrue(Product::where('name', 'Demo bottle')->exists());

        $name = json_decode(file_get_contents(resource_path('data/exercise-suggestions.json')), true)[0]['name'];
        Page::test(Livewire\Exercise\ExerciseLibrary::class)->call('add', $name)->assertHasNoErrors();
        $this->assertDatabaseHas('exercises', ['name' => $name]);
    }
}
