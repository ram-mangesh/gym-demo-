<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use App\Models\Traits\BelongsToGym;

class Invoice extends Model
{
    use HasFactory, BelongsToGym;

    protected $guarded = ['id'];

    protected $casts = [
        'invoice_date' => 'date',
        'due_date' => 'date',
        'sub_total' => 'decimal:2',
        'discount_value' => 'decimal:2',
        'discount_amount' => 'decimal:2',
        'total_amount' => 'decimal:2',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function details(): HasMany
    {
        return $this->hasMany(InvoiceDetail::class);
    }

    public function taxes(): HasMany
    {
        return $this->hasMany(InvoiceTax::class);
    }

    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }

    public function getPaidAmountAttribute(): float
    {
        if ($this->relationLoaded('payments')) {
            return (float) round($this->payments
                ->filter(function ($payment) {
                    return in_array(strtolower($payment->status ?? ''), ['completed', 'partially_paid']);
                })
                ->sum('amount_paid'), 2);
        }

        return (float) round($this->payments()
            ->where(function ($query) {
                $query->whereIn('status', ['completed', 'partially_paid', 'Completed', 'Partially Paid']);
            })
            ->sum('amount_paid'), 2);
    }

    public function getDueAmountAttribute(): float
    {
        return max(0, (float) round((float) $this->total_amount - (float) $this->paid_amount, 2));
    }

    public function syncPaymentStatus(): void
    {
        if ($this->status === 'cancelled') {
            return;
        }

        $paid = (float) round($this->paid_amount, 2);
        $total = (float) round((float) $this->total_amount, 2);

        $newStatus = match(true) {
            $paid >= $total && $total > 0 => 'paid',
            $paid > 0 => 'partially_paid',
            default => 'unpaid'
        };

        if ($this->status !== $newStatus) {
            $this->status = $newStatus;
            $this->saveQuietly();
        }
    }
}
