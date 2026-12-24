<?php

namespace App\Http\Resources\Member;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class InvoiceResource extends JsonResource
{
    use FormatsMoney;

    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'number' => $this->invoice_prefix . $this->invoice_number,
            'status' => $this->status,
            'invoice_date' => $this->invoice_date?->toDateString(),
            'due_date' => $this->due_date?->toDateString(),
            'total' => $this->money($request, $this->total_amount),
            'paid' => $this->money($request, $this->paid_amount),
            'due' => $this->money($request, $this->status === 'cancelled' ? 0 : $this->due_amount),

            $this->mergeWhen($this->relationLoaded('details'), fn () => [
                'sub_total' => $this->money($request, $this->sub_total),
                'discount' => $this->money($request, $this->discount_amount),
                // Whatever the total holds beyond the discounted subtotal is tax.
                'tax' => $this->money($request, max(
                    0,
                    (float) $this->total_amount - ((float) $this->sub_total - (float) $this->discount_amount)
                )),
                'items' => $this->details->map(fn ($item) => [
                    'name' => $item->name,
                    'quantity' => (int) $item->quantity,
                    'unit_price' => $this->money($request, $item->unit_price),
                    'amount' => $this->money($request, $item->amount),
                ])->values(),
                'payments' => PaymentResource::collection($this->payments),
            ]),
        ];
    }
}
