<?php

namespace App\Http\Controllers\Api\Staff;

use App\Http\Resources\Member\InvoiceResource;
use App\Http\Resources\Member\PaymentResource;
use App\Models\Invoice;
use App\Models\Payment;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class BillingController extends StaffApiController
{
    public function invoices(Request $request)
    {
        $data = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', 'in:due,paid'],
        ]);
        $search = trim($data['search'] ?? '');

        $query = Invoice::with(['payments', 'user'])
            ->when(($data['status'] ?? null) === 'due', fn ($q) => $q->whereIn('status', ['unpaid', 'partially_paid']))
            ->when(($data['status'] ?? null) === 'paid', fn ($q) => $q->where('status', 'paid'))
            ->when($search !== '', fn ($q) => $q->where(fn ($w) => $w
                ->where('invoice_number', 'like', "%$search%")
                ->orWhereHas('user', fn ($u) => $u->where('name', 'like', "%$search%"))))
            ->orderByDesc('invoice_date')
            ->orderByDesc('id');

        return $this->rows($request, $query, fn ($invoices) => $invoices->map(
            fn (Invoice $i) => (new InvoiceResource($i))->resolve($request) + ['member' => $i->user?->name]
        ));
    }

    public function invoice(Request $request, int $invoice)
    {
        $row = Invoice::with(['details', 'payments', 'user'])->findOrFail($invoice);

        return response()->json([
            'data' => (new InvoiceResource($row))->resolve($request) + ['member' => $row->user?->name],
        ]);
    }

    public function payments(Request $request)
    {
        $query = Payment::with('user')->orderByDesc('payment_date')->orderByDesc('id');

        return $this->rows($request, $query, fn ($payments) => $payments->map(
            fn (Payment $p) => (new PaymentResource($p))->resolve($request) + ['member' => $p->user?->name]
        ));
    }

    /** Records money the gym has already received. Nothing is charged here. */
    public function pay(Request $request, int $invoice)
    {
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'decimal:0,2', 'min:0.01'],
            'mode' => ['required', Rule::in(array_keys(trans('finance.payments.methods', [], 'en')))],
            'paid_on' => ['required', 'date_format:Y-m-d', 'before:tomorrow'],
            'transaction_no' => ['nullable', 'string', 'max:255'],
        ]);

        return $this->once($request, fn () => DB::transaction(function () use ($data, $invoice) {
            $row = Invoice::lockForUpdate()->findOrFail($invoice);

            if ($row->status === 'cancelled' || $row->due_amount <= 0) {
                $this->refuse('nothing_due', 'Nothing is due on this invoice.');
            }
            if (round((float) $data['amount'], 2) > $row->due_amount) {
                throw ValidationException::withMessages(['amount' => 'The amount is more than what is due.']);
            }
            if (!empty($data['transaction_no'])
                && Payment::withoutGlobalScopes()->where('transaction_no', $data['transaction_no'])->exists()) {
                throw ValidationException::withMessages(['transaction_no' => 'This transaction number is already used.']);
            }

            $day = Carbon::createFromFormat('!Y-m-d', $data['paid_on']);
            $payment = Payment::create([
                'user_id' => $row->user_id,
                'invoice_id' => $row->id,
                'amount_paid' => $data['amount'],
                'payment_date' => $day->isToday() ? now() : $day,
                'payment_mode' => $data['mode'],
                'transaction_no' => $data['transaction_no'] ?? null,
                'status' => 'completed',
            ]);
            $row->unsetRelation('payments');
            $row->syncPaymentStatus();

            return ['id' => $payment->id, 'invoice_status' => $row->status];
        }));
    }
}
