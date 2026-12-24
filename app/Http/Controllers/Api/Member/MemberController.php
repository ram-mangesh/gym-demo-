<?php

namespace App\Http\Controllers\Api\Member;

use App\Http\Controllers\Api\PresentsGymData;
use App\Http\Controllers\Controller;
use App\Http\Resources\Member\InvoiceResource;
use App\Http\Resources\Member\MembershipResource;
use App\Http\Resources\Member\PaymentResource;
use App\Models\Attendance;
use App\Models\Message;
use Carbon\Carbon;
use Illuminate\Http\Request;

/**
 * Read-only data for the signed-in member.
 *
 * Every query starts from $request->user(). Never take a user or gym id from
 * the request here.
 */
class MemberController extends Controller
{
    use PresentsGymData;

    private const LIST_LIMIT = 100;

    public function membership(Request $request)
    {
        $memberships = $this->memberships([$request->user()->id]);
        $current = $this->currentMembership($memberships);

        return response()->json(['data' => [
            'current' => $current ? (new MembershipResource($current))->resolve($request) : null,
            'history' => MembershipResource::collection(
                $memberships->reject(fn ($m) => $m->is($current))->values()
            )->resolve($request),
        ]]);
    }

    public function qr(Request $request)
    {
        return response()->json(['data' => [
            'png_base64' => base64_encode($request->user()->qr_code),
        ]]);
    }

    public function invoices(Request $request)
    {
        return InvoiceResource::collection(
            $request->user()->invoices()
                ->with('payments')
                ->orderByDesc('invoice_date')
                ->orderByDesc('id')
                ->limit(self::LIST_LIMIT)
                ->get()
        );
    }

    public function invoice(Request $request, int $invoice)
    {
        return new InvoiceResource(
            $request->user()->invoices()->with(['details', 'payments'])->findOrFail($invoice)
        );
    }

    public function payments(Request $request)
    {
        return PaymentResource::collection(
            $request->user()->payments()
                ->orderByDesc('payment_date')
                ->orderByDesc('id')
                ->limit(self::LIST_LIMIT)
                ->get()
        );
    }

    public function attendance(Request $request)
    {
        $data = $request->validate(['month' => ['nullable', 'date_format:Y-m']]);

        $start = isset($data['month'])
            ? Carbon::createFromFormat('!Y-m', $data['month'])
            : now()->startOfMonth();

        $rows = $request->user()->attendances()
            ->with('activityClass')
            ->whereBetween('check_in_at', [$start, $start->copy()->endOfMonth()])
            ->orderByDesc('check_in_at')
            ->get();

        return response()->json(['data' => [
            'month' => $start->format('Y-m'),
            'days_present' => $rows->whereIn('status', ['present', 'late'])
                ->unique(fn (Attendance $a) => $a->check_in_at->toDateString())
                ->count(),
            'records' => $rows->map(fn (Attendance $a) => [
                'id' => $a->id,
                'date' => $a->check_in_at->toDateString(),
                'check_in' => $a->check_in_at->format('H:i'),
                'check_out' => $a->check_out_at?->format('H:i'),
                'status' => $a->status,
                'class' => $a->activityClass?->name,
            ])->values(),
        ]]);
    }

    public function classes(Request $request)
    {
        $user = $request->user();
        $current = $this->currentMembership($this->memberships([$user->id]));

        if (!$current?->membership) {
            return response()->json(['data' => []]);
        }

        $enrolled = $user->memberEnrollments()->active()->pluck('available_time_slot_id');

        $classes = $current->membership->activityClasses()
            ->where('activity_classes.is_active', true)
            ->with($this->weeklySlots())
            ->orderBy('activity_classes.name')
            ->get();

        return response()->json(['data' => $this->classRows($classes, $enrolled)]);
    }

    public function messages(Request $request)
    {
        $user = $request->user();
        $current = $this->currentMembership($this->memberships([$user->id]));
        $classIds = $current?->membership?->activityClasses()->pluck('activity_classes.id') ?? collect();

        $messages = Message::query()
            ->where('gym_id', $user->gym_id)
            ->where('recipient_type', 'members')
            ->where(fn ($q) => $q
                ->whereHas('recipients', fn ($r) => $r->where('user_id', $user->id))
                // No recipient list means it went to all members, or to all
                // members whose plan includes the chosen class.
                ->orWhere(fn ($all) => $all
                    ->whereDoesntHave('recipients')
                    ->where(fn ($ids) => $ids->whereNull('recipient_ids')->orWhereJsonLength('recipient_ids', 0))
                    ->where(fn ($class) => $class
                        ->whereNull('activity_class_id')
                        ->orWhereIn('activity_class_id', $classIds))))
            ->with('creator')
            ->latest()
            ->limit(self::LIST_LIMIT)
            ->get();

        return response()->json(['data' => $messages->map(fn (Message $m) => $this->messageRow($m))]);
    }
}
