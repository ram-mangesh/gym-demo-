<?php

namespace App\Services;

use App\Models\Invoice;
use App\Models\InvoiceDetail;
use App\Models\MembershipFrequency;
use App\Models\User;
use App\Models\UserMembership;
use Illuminate\Support\Facades\DB;

/**
 * Puts a member on a plan and writes its unpaid invoice.
 *
 * With a plan still running, the new one waits and starts the day after it
 * ends. Otherwise it starts today.
 */
class AssignMembership
{
    /** @return array{0: ?UserMembership, 1: ?string} the membership, or a problem code */
    public function handle(User $user, MembershipFrequency $option): array
    {
        return DB::transaction(function () use ($user, $option) {
            // Two people renewing the same member at once must not both succeed.
            User::whereKey($user->id)->lockForUpdate()->first();

            $plans = UserMembership::where('user_id', $user->id)->orderByDesc('membership_start_date')->get();
            $is = fn (UserMembership $m, string $status) => strtolower((string) $m->membership_status) === $status;

            if ($plans->contains(fn ($m) => $is($m, 'upcoming'))) {
                return [null, 'plan_waiting'];
            }

            $marked = $plans->filter(fn ($m) => $is($m, 'active'));
            $running = $marked->filter(fn ($m) => !$m->membership_expiry_date
                || $m->membership_expiry_date->copy()->endOfDay()->isFuture())
                ->sortByDesc('membership_expiry_date')
                ->first();

            if ($running && ($running->auto_renewal || !$running->membership_expiry_date)) {
                return [null, 'plan_renews'];
            }

            $start = $running ? $running->membership_expiry_date->copy()->addDay() : now()->startOfDay();

            $plan = new UserMembership();
            $plan->fill([
                'user_id' => $user->id,
                'membership_id' => $option->membership_id,
                'membership_frequency_id' => $option->id,
                'membership_start_date' => $start->toDateString(),
                'membership_expiry_date' => $plan->calculateDate($option->frequency->slug, $start)->toDateString(),
                'membership_status' => $running ? 'upcoming' : 'active',
                'auto_renewal' => false,
                'last_renewal_date' => $plans->first()?->membership_start_date,
                'parent_membership_id' => $running?->id,
            ])->save();

            if (!$running) {
                // Plans that ran out but were never marked by the nightly job.
                $marked->each(fn ($m) => $m->update(['membership_status' => 'expired']));
                $user->update(['latest_membership_id' => $plan->id]);
            }

            $this->invoice($user, $plan, $option);

            return [$plan, null];
        });
    }

    /** Unpaid, due in 7 days. The gym is set here because the nightly job has no signed-in user. */
    public function invoice(User $user, UserMembership $plan, MembershipFrequency $option): void
    {
        $next = ((int) Invoice::max('id')) + 1;

        $invoice = Invoice::create([
            'gym_id' => $plan->gym_id,
            'user_id' => $user->id,
            'user_membership_id' => $plan->id,
            'invoice_date' => now()->toDateString(),
            'due_date' => now()->addDays(7)->toDateString(),
            'invoice_prefix' => 'INV-',
            'invoice_number' => str_pad((string) $next, 3, '0', STR_PAD_LEFT),
            'status' => 'unpaid',
            'sub_total' => $option->price,
            'discount_type' => '%',
            'discount_value' => 0,
            'discount_amount' => 0,
            'total_amount' => $option->price,
        ]);

        InvoiceDetail::create([
            'gym_id' => $plan->gym_id,
            'invoice_id' => $invoice->id,
            'user_membership_id' => $plan->id,
            'membership_frequency_id' => $option->id,
            'name' => $option->membership->name . ' (' . $option->frequency->name . ')',
            'description' => $option->membership->services->pluck('name')->implode(', '),
            'quantity' => 1,
            'unit_price' => $option->price,
            'amount' => $option->price,
        ]);
    }
}
