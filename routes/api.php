<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\ExerciseController;
use App\Http\Controllers\Api\Member\MemberController;
use App\Http\Controllers\Api\Staff\AttendanceController;
use App\Http\Controllers\Api\Staff\BillingController;
use App\Http\Controllers\Api\Staff\MemberAdminController;
use App\Http\Controllers\Api\Staff\OverviewController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::get('/user', function (Request $request) {
    return $request->user();
})->middleware('auth:sanctum');

// Mobile app (GymMane): one sign-in for every role.
Route::prefix('v1')->name('api.')->group(function () {
    Route::post('login', [AuthController::class, 'login'])->middleware('throttle:member-login')->name('login');

    Route::middleware(['auth:sanctum', 'throttle:120,1'])->group(function () {
        Route::post('logout', [AuthController::class, 'logout'])->name('logout');
        Route::get('me', [AuthController::class, 'me'])->name('me');
        Route::get('exercises', [ExerciseController::class, 'library'])->name('exercises');
        Route::get('exercises/{exercise}/media', [ExerciseController::class, 'media'])->whereNumber('exercise')->name('exercises.media');

        // The signed-in member's own data, read only.
        Route::prefix('member')->name('member.')->middleware('member')->controller(MemberController::class)->group(function () {
            Route::get('membership', 'membership')->name('membership');
            Route::get('qr', 'qr')->name('qr');
            Route::get('invoices', 'invoices')->name('invoices');
            Route::get('invoices/{invoice}', 'invoice')->whereNumber('invoice')->name('invoice');
            Route::get('payments', 'payments')->name('payments');
            Route::get('attendance', 'attendance')->name('attendance');
            Route::get('classes', 'classes')->name('classes');
            Route::get('messages', 'messages')->name('messages');
        });

        // Admin and staff. Every route names the permission it needs.
        Route::prefix('staff')->name('staff.')->group(function () {
            Route::controller(OverviewController::class)->group(function () {
                Route::get('dashboard', 'dashboard')->middleware('gym.staff:view_dashboard')->name('dashboard');
                Route::get('revenue', 'revenue')->middleware('gym.staff:view_revenue_reports')->name('revenue');
                Route::get('team', 'staff')->middleware('gym.staff:view_staff')->name('team');
                Route::get('plans', 'plans')->middleware('gym.staff:view_memberships,edit_member')->name('plans');
                Route::get('classes', 'classes')->middleware('gym.staff:view_activity_classes')->name('classes');
                Route::get('messages', 'messages')->middleware('gym.staff:view_messages')->name('messages');
                Route::post('messages', 'sendMessage')->middleware('gym.staff:add_message')->name('messages.send');
            });

            Route::controller(MemberAdminController::class)->prefix('members')->name('members.')->group(function () {
                Route::get('/', 'index')->middleware('gym.staff:view_members')->name('index');
                Route::post('/', 'store')->middleware('gym.staff:add_member')->name('store');
                Route::get('{member}', 'show')->whereNumber('member')->middleware('gym.staff:view_members')->name('show');
                Route::post('{member}', 'update')->whereNumber('member')->middleware('gym.staff:edit_member')->name('update');
                Route::post('{member}/plan', 'assignPlan')->whereNumber('member')->middleware('gym.staff:edit_member')->name('plan');
                Route::post('{member}/password', 'resetPassword')->whereNumber('member')->middleware('gym.staff:change_password')->name('password');
            });

            Route::controller(BillingController::class)->group(function () {
                Route::get('invoices', 'invoices')->middleware('gym.staff:view_invoices')->name('invoices');
                Route::get('invoices/{invoice}', 'invoice')->whereNumber('invoice')->middleware('gym.staff:view_invoices')->name('invoice');
                Route::post('invoices/{invoice}/payments', 'pay')->whereNumber('invoice')->middleware('gym.staff:add_payment')->name('pay');
                Route::get('payments', 'payments')->middleware('gym.staff:view_payments')->name('payments');
            });

            Route::controller(ExerciseController::class)->prefix('exercises')->name('exercises.')->group(function () {
                Route::get('/', 'index')->middleware('gym.staff:view_exercises')->name('index');
                Route::post('/', 'store')->middleware('gym.staff:add_exercise')->name('store');
                Route::post('{exercise}', 'update')->whereNumber('exercise')->middleware('gym.staff:edit_exercise')->name('update');
                Route::post('{exercise}/delete', 'destroy')->whereNumber('exercise')->middleware('gym.staff:delete_exercise')->name('delete');
            });

            Route::controller(AttendanceController::class)->group(function () {
                Route::get('attendance', 'day')->middleware('gym.staff:view_member_attendance,view_staff_attendance')->name('attendance');
                Route::get('people', 'findPeople')->middleware('gym.staff:scan_qr_code')->name('people');
                Route::post('check-in', 'checkIn')->middleware('gym.staff:scan_qr_code')->name('check-in');
            });
        });
    });
});
