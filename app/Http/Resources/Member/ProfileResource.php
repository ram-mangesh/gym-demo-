<?php

namespace App\Http\Resources\Member;

use App\Services\MobileAccess;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ProfileResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'phone' => $this->phone_number,
            'role' => MobileAccess::role($this->resource),
            'permissions' => MobileAccess::permissions($this->resource),
            'gym' => [
                'id' => $this->gym_id,
                'name' => $this->gym?->name,
                'phone' => $this->gym?->phone,
            ],
        ];
    }
}
