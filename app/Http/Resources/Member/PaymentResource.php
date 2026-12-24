<?php

namespace App\Http\Resources\Member;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class PaymentResource extends JsonResource
{
    use FormatsMoney;

    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'invoice_id' => $this->invoice_id,
            'amount' => $this->money($request, $this->amount_paid),
            'mode' => $this->payment_mode,
            'status' => $this->status,
            'transaction_no' => $this->transaction_no,
            'paid_on' => $this->payment_date?->toDateString(),
        ];
    }
}
