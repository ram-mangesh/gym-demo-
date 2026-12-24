<?php

namespace App\Http\Resources\Member;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class MembershipResource extends JsonResource
{
    use FormatsMoney;

    public function toArray(Request $request): array
    {
        $expiry = $this->membership_expiry_date;
        $today = now()->startOfDay();

        // The nightly job marks memberships expired. Trust the date over the
        // stored status so a late or stopped scheduler never shows "active".
        // The web form saves "Active", other places save "active".
        $status = strtolower((string) $this->membership_status);
        if ($status === 'active' && $expiry && $expiry->copy()->endOfDay()->isPast()) {
            $status = 'expired';
        }

        return [
            'id' => $this->id,
            'plan' => $this->membership?->name,
            'description' => $this->membership?->description,
            'frequency' => $this->membershipFrequency?->frequency?->name,
            'price' => $this->membershipFrequency
                ? $this->money($request, $this->membershipFrequency->price)
                : null,
            'status' => $status,
            'start_date' => $this->membership_start_date?->toDateString(),
            'expiry_date' => $expiry?->toDateString(),
            'days_left' => $status === 'active' && $expiry
                ? (int) $today->diffInDays($expiry->copy()->startOfDay())
                : null,
            'auto_renewal' => (bool) $this->auto_renewal,
            'services' => $this->membership?->services->pluck('name')->values() ?? [],
        ];
    }
}
