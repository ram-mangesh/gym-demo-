<?php

namespace App\Livewire\Attendance;

use Livewire\Component;
use App\Models\User;
use App\Models\Attendance;
use App\Models\Invoice;
use Carbon\Carbon;

class LiveScanner extends Component
{
    public $scannedUser = null;
    public $scanResult = null; // ['status' => 'success'|'warning'|'error', 'title' => '', 'message' => '']
    public $manualSearch = '';
    public $searchResults = [];
    public $todayStats = [
        'total' => 0,
        'members' => 0,
        'staff' => 0,
    ];
    public $recentScans = [];

    protected $listeners = ['qrCodeScanned' => 'processQrCode'];

    public function mount()
    {
        $this->refreshStatsAndScans();
    }

    public function refreshStatsAndScans()
    {
        $gymId = gym()->id;
        $today = now()->toDateString();

        $todayAttendances = Attendance::where('gym_id', $gymId)
            ->whereDate('check_in_at', $today)
            ->get();

        $this->todayStats = [
            'total' => $todayAttendances->count(),
            'members' => $todayAttendances->where('role_type', 'member')->count(),
            'staff' => $todayAttendances->whereIn('role_type', ['staff', 'admin'])->count(),
        ];

        $this->recentScans = Attendance::where('gym_id', $gymId)
            ->whereDate('check_in_at', $today)
            ->with(['user.roles', 'user.latestMembership.membership'])
            ->orderBy('check_in_at', 'desc')
            ->limit(10)
            ->get()
            ->map(function ($att) {
                return [
                    'id' => $att->id,
                    'name' => $att->user?->name ?? 'Unknown',
                    'email' => $att->user?->email ?? '',
                    'photo' => $att->user?->profile_photo_url ?? asset('images/avatar.svg'),
                    'role' => ucfirst($att->role_type),
                    'time' => $att->check_in_at ? $att->check_in_at->format('g:i A') : '',
                    'method' => $att->method,
                    'status' => $att->status,
                ];
            })
            ->toArray();
    }

    public function processQrCode($rawScanData)
    {
        $rawScanData = trim($rawScanData);
        if (empty($rawScanData)) {
            return;
        }

        // Extract token from full URL if scanned as URL
        // e.g., http://127.0.0.1:8013/attendance/qr-codes/record/15_1789878187
        $token = $rawScanData;
        if (str_contains($rawScanData, '/attendance/qr-codes/record/')) {
            $parts = explode('/attendance/qr-codes/record/', $rawScanData);
            $token = end($parts);
        }

        // Clean token
        $token = trim($token, "/?# ");

        $gymId = gym()->id;

        // 1. Search user by scan_code or ID
        $user = User::where('gym_id', $gymId)
            ->where(function ($q) use ($token) {
                $q->where('scan_code', $token)
                  ->orWhere('id', $token);
            })
            ->first();

        if (!$user) {
            $this->scanResult = [
                'status' => 'error',
                'title' => __('attendance.invalid_qr_code') ?: 'Invalid QR Code',
                'message' => 'No registered member or staff found for this QR code in this gym.',
            ];
            $this->scannedUser = null;
            $this->dispatch('scan-feedback', ['status' => 'error', 'message' => $this->scanResult['message']]);
            return;
        }

        $this->recordUserAttendance($user);
    }

    public function updatedManualSearch($value)
    {
        $value = trim($value);
        if (strlen($value) < 2) {
            $this->searchResults = [];
            return;
        }

        $gymId = gym()->id;
        $this->searchResults = User::where('gym_id', $gymId)
            ->where(function ($q) use ($value) {
                $q->where('name', 'like', '%' . $value . '%')
                  ->orWhere('email', 'like', '%' . $value . '%')
                  ->orWhere('phone_number', 'like', '%' . $value . '%');
            })
            ->limit(5)
            ->get(['id', 'name', 'email', 'profile_photo_path'])
            ->toArray();
    }

    public function selectManualUser($userId)
    {
        $user = User::where('gym_id', gym()->id)->find($userId);
        if ($user) {
            $this->manualSearch = '';
            $this->searchResults = [];
            $this->recordUserAttendance($user, 'manual');
        }
    }

    protected function recordUserAttendance(User $user, $method = 'scanner')
    {
        $gymId = gym()->id;
        $roleName = $user->roles->first()?->name ?? 'member-' . $gymId;
        $roleWithoutGym = explode('-', $roleName)[0];
        if (!in_array($roleWithoutGym, ['member', 'staff', 'admin'])) {
            $roleWithoutGym = 'member';
        }

        // Get Membership info if member
        $membershipInfo = null;
        $isMembershipActive = true;
        $dueAmount = 0;

        if ($roleWithoutGym === 'member') {
            $latestMembership = $user->latestMembership;
            if ($latestMembership) {
                $status = $latestMembership->membership_status;
                $expiry = $latestMembership->membership_expiry_date;
                $isExpired = $status === 'expired' || ($expiry && Carbon::parse($expiry)->endOfDay()->isPast());
                $isMembershipActive = !$isExpired;

                $membershipInfo = [
                    'plan_name' => $latestMembership->membership?->name ?? 'General Membership',
                    'status' => $isExpired ? 'expired' : 'active',
                    'expiry_date' => $expiry ? Carbon::parse($expiry)->format('d M, Y') : 'N/A',
                    'is_expired' => $isExpired,
                ];
            } else {
                $membershipInfo = [
                    'plan_name' => 'No Active Plan',
                    'status' => 'none',
                    'expiry_date' => 'N/A',
                    'is_expired' => true,
                ];
                $isMembershipActive = false;
            }

            // Check unpaid invoices
            $dueAmount = Invoice::where('user_id', $user->id)
                ->whereIn('status', ['unpaid', 'partially_paid'])
                ->get()
                ->sum(fn($inv) => $inv->due_amount);
        }

        // Duplicate Check: Check if user already checked in within the last 5 minutes today
        $recentCheckIn = Attendance::where('gym_id', $gymId)
            ->where('user_id', $user->id)
            ->whereDate('check_in_at', now()->toDateString())
            ->where('check_in_at', '>=', now()->subMinutes(5))
            ->latest('check_in_at')
            ->first();

        if ($recentCheckIn) {
            $timeStr = $recentCheckIn->check_in_at->format('g:i A');
            $this->scanResult = [
                'status' => 'warning',
                'title' => 'Already Checked-in',
                'message' => "{$user->name} was already marked Present at {$timeStr}.",
            ];

            $this->scannedUser = [
                'name' => $user->name,
                'email' => $user->email,
                'photo' => $user->profile_photo_url,
                'role' => ucfirst($roleWithoutGym),
                'check_in_time' => $timeStr,
                'membership' => $membershipInfo,
                'due_amount' => $dueAmount,
                'is_duplicate' => true,
            ];

            $this->dispatch('scan-feedback', [
                'status' => 'warning',
                'name' => $user->name,
                'message' => "Already checked in at {$timeStr}",
            ]);

            return;
        }

        // Create new Attendance Record
        $attendance = Attendance::create([
            'user_id' => $user->id,
            'gym_id' => $gymId,
            'role_type' => $roleWithoutGym,
            'status' => 'present',
            'check_in_at' => now(),
            'method' => $method,
            'notes' => $method === 'scanner' ? 'Live Camera QR Scan' : 'Manual Live Kiosk Entry',
        ]);

        $checkInTime = $attendance->check_in_at->format('g:i A');

        $statusType = 'success';
        $messageTitle = 'Check-in Successful';
        $messageBody = "Welcome, {$user->name}! Attendance recorded at {$checkInTime}.";

        if ($membershipInfo && $membershipInfo['is_expired']) {
            $statusType = 'warning';
            $messageTitle = 'Check-in Recorded (Membership Expired)';
            $messageBody = "{$user->name} checked-in at {$checkInTime}, but their membership is EXPIRED.";
        }

        $this->scanResult = [
            'status' => $statusType,
            'title' => $messageTitle,
            'message' => $messageBody,
        ];

        $this->scannedUser = [
            'name' => $user->name,
            'email' => $user->email,
            'photo' => $user->profile_photo_url,
            'role' => ucfirst($roleWithoutGym),
            'check_in_time' => $checkInTime,
            'membership' => $membershipInfo,
            'due_amount' => $dueAmount,
            'is_duplicate' => false,
        ];

        $this->refreshStatsAndScans();

        $this->dispatch('scan-feedback', [
            'status' => $statusType,
            'name' => $user->name,
            'message' => $messageBody,
            'plan' => $membershipInfo['plan_name'] ?? null,
            'is_expired' => $membershipInfo['is_expired'] ?? false,
        ]);
    }

    public function clearScannedUser()
    {
        $this->scannedUser = null;
        $this->scanResult = null;
    }

    public function render()
    {
        return view('livewire.attendance.live-scanner');
    }
}
