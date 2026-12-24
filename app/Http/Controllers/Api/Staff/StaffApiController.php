<?php

namespace App\Http\Controllers\Api\Staff;

use App\Http\Controllers\Api\PresentsGymData;
use App\Http\Controllers\Controller;
use App\Http\Resources\Member\FormatsMoney;
use App\Models\Invoice;
use App\Models\User;
use App\Services\MobileAccess;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

/**
 * Base of the staff API. The gym always comes from the signed-in user, never
 * from the request. Attendance has no gym scope of its own, so queries on it
 * must filter by gym_id themselves.
 */
abstract class StaffApiController extends Controller
{
    use FormatsMoney;
    use PresentsGymData;

    private const PAGE = 30;
    private const MAX_ROWS = 300;

    protected function can(string $permission): bool
    {
        return MobileAccess::allows(request()->user(), $permission);
    }

    /** Active and inactive users of this gym holding any of the given roles. */
    protected function people(string ...$roles): Builder
    {
        $gym = request()->user()->gym_id;

        return User::query()
            ->where('users.gym_id', $gym)
            ->whereHas('roles', fn ($q) => $q->whereIn('name', array_map(fn ($r) => "$r-$gym", $roles)));
    }

    protected function searchPeople(Builder $query, ?string $search): Builder
    {
        $search = trim((string) $search);

        return $query->when($search !== '', fn ($q) => $q->where(fn ($w) => $w
            ->where('name', 'like', "%$search%")
            ->orWhere('email', 'like', "%$search%")
            ->orWhere('phone_number', 'like', "%$search%")));
    }

    /**
     * The first `limit` rows, and whether there are more. The app asks for a
     * higher limit to show more.
     */
    protected function rows(Request $request, $query, Closure $map)
    {
        $limit = $request->validate([
            'limit' => ['nullable', 'integer', 'min:1', 'max:' . self::MAX_ROWS],
        ])['limit'] ?? self::PAGE;

        $rows = $query->limit($limit + 1)->get();

        return response()->json([
            'data' => $map($rows->take($limit)->values()),
            'has_more' => $rows->count() > $limit && $limit < self::MAX_ROWS,
        ]);
    }

    protected function dueOf(int $userId): float
    {
        return (float) Invoice::with('payments')
            ->where('user_id', $userId)
            ->whereIn('status', ['unpaid', 'partially_paid'])
            ->get()
            ->sum(fn (Invoice $i) => $i->due_amount);
    }

    /**
     * Runs a write once per request_id. When a phone loses the connection and
     * sends the same request again, it gets the first answer back instead of a
     * second payment, plan or message.
     */
    protected function once(Request $request, Closure $write)
    {
        $id = $request->validate(['request_id' => ['required', 'uuid']])['request_id'];
        $key = 'mobile-write:' . $request->user()->id . ':' . sha1($request->path()) . ":$id";

        return Cache::lock("$key:lock", 30)->block(10, function () use ($key, $write) {
            $answer = Cache::get($key);
            if ($answer === null) {
                $answer = $write();
                Cache::put($key, $answer, now()->addDay());
            }

            return response()->json(['data' => $answer]);
        });
    }

    protected function refuse(string $code, string $message): never
    {
        throw new HttpResponseException(response()->json(compact('code', 'message'), 422));
    }
}
