<?php

namespace App\Http\Controllers\Api\Staff;

use App\Mail\MessageMail;
use App\Models\ActivityClass;
use App\Models\Invoice;
use App\Models\Membership;
use App\Models\Message;
use App\Models\Payment;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

/** Dashboard, revenue, staff, plans, classes and messages. */
class OverviewController extends StaffApiController
{
    /** Same figures as the web dashboard. */
    public function dashboard(Request $request)
    {
        return response()->json(['data' => [
            'members' => $this->people('member')->count(),
            'staff' => $this->people('staff')->count(),
            'active_classes' => ActivityClass::where('is_active', 1)->count(),
            'month_revenue' => $this->money($request, Payment::where('status', 'completed')
                ->where('payment_date', '>=', now()->startOfMonth())
                ->sum('amount_paid')),
            'unpaid' => $this->money($request, Invoice::with('payments')
                ->whereIn('status', ['unpaid', 'partially_paid'])
                ->get()
                ->sum(fn (Invoice $i) => $i->due_amount)),
        ]]);
    }

    public function revenue(Request $request)
    {
        $year = (int) ($request->validate([
            'year' => ['nullable', 'integer', 'between:2000,2100'],
        ])['year'] ?? now()->year);

        $months = Payment::where('status', 'completed')
            ->inYear($year)
            ->get(['payment_date', 'amount_paid'])
            ->groupBy(fn (Payment $p) => $p->payment_date->month)
            ->map(fn ($payments) => $payments->sum('amount_paid'));

        return response()->json(['data' => [
            'year' => $year,
            'total' => $this->money($request, $months->sum()),
            'months' => collect(range(1, 12))->map(fn ($m) => $this->money($request, $months[$m] ?? 0)),
        ]]);
    }

    public function staff(Request $request)
    {
        $query = $this->searchPeople($this->people('staff', 'admin'), $request->query('search'))
            ->with(['roles', 'staffDetail.staffType'])
            ->orderBy('name');

        return $this->rows($request, $query, fn ($users) => $users->map(fn (User $u) => [
            'id' => $u->id,
            'name' => $u->name,
            'email' => $u->email,
            'phone' => $u->phone_number,
            'active' => (bool) $u->is_active,
            'role' => $u->isAdmin() ? 'admin' : 'staff',
            'type' => $u->staffDetail?->staffType?->name,
        ]));
    }

    /** Plans a member can be put on, with a price for each duration. */
    public function plans(Request $request)
    {
        $plans = Membership::with(['membershipFrequencies.frequency', 'services'])
            ->where('is_active', true)
            ->orderBy('name')
            ->get();

        return response()->json(['data' => $plans->map(fn (Membership $plan) => [
            'id' => $plan->id,
            'name' => $plan->name,
            'services' => $plan->services->pluck('name')->values(),
            'options' => $plan->membershipFrequencies->map(fn ($option) => [
                'id' => $option->id,
                'frequency' => $option->frequency?->name,
                'price' => $this->money($request, $option->price),
            ])->values(),
        ])]);
    }

    public function classes()
    {
        $classes = ActivityClass::where('is_active', true)
            ->with($this->weeklySlots())
            ->orderBy('name')
            ->get();

        return response()->json(['data' => $this->classRows($classes, collect())]);
    }

    public function messages(Request $request)
    {
        return $this->rows(
            $request,
            Message::with('creator')->latest()->latest('id'),
            fn ($messages) => $messages->map(fn (Message $m) => $this->messageRow($m)
                + ['to' => str_contains($m->recipient_type, 'staff') ? 'staff' : 'members'])
        );
    }

    /** Sends to every member or every staff user, in the app and by email. */
    public function sendMessage(Request $request)
    {
        $data = $request->validate([
            'subject' => ['required', 'string', 'max:255'],
            'body' => ['required', 'string', 'max:5000'],
            'to' => ['required', 'in:members,staff'],
        ]);

        return $this->once($request, function () use ($request, $data) {
            $message = Message::create([
                'subject' => $data['subject'],
                'body' => $data['body'],
                'recipient_type' => $data['to'],
                'recipient_ids' => [],
                'created_by' => $request->user()->id,
            ]);

            $people = $data['to'] === 'members' ? $this->people('member') : $this->people('staff', 'admin');

            try {
                foreach ($people->where('is_active', 1)->get() as $user) {
                    Mail::to($user->email)->queue(new MessageMail($message, $user));
                }
            } catch (\Throwable $e) {
                // The message is already readable in the app.
                Log::error('Could not queue message emails: ' . $e->getMessage());
            }

            return ['id' => $message->id];
        });
    }
}
