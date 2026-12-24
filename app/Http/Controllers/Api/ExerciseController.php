<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Api\Staff\StaffApiController;
use App\Models\Exercise;
use App\Services\MobileAccess;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

/** The gym's own exercises: everyone reads them, staff with permission manage them. */
class ExerciseController extends StaffApiController
{
    /** What the app adds to its built-in exercises, for every role. */
    public function library(Request $request)
    {
        $user = $request->user();
        if (!$user->is_active || !MobileAccess::role($user)) {
            return response()->json(['code' => 'no_access', 'message' => 'This account cannot use the app.'], 403);
        }
        MobileAccess::enter($user);

        $exercises = has_module_access('exercises')
            ? $this->ofGym($request)->where('is_active', true)->orderBy('name')->get()
            : collect();

        return response()->json(['data' => $exercises->map(fn ($e) => $this->row($e))]);
    }

    /** The gym's own GIF. As text in JSON, like the QR code. */
    public function media(Request $request, int $exercise)
    {
        $user = $request->user();
        abort_unless($user->is_active && MobileAccess::role($user), 403);

        $path = $this->ofGym($request)->findOrFail($exercise)->media_path;
        abort_unless($path && Storage::disk('private')->exists($path), 404);

        return response()->json(['data' => ['base64' => base64_encode(Storage::disk('private')->get($path))]]);
    }

    public function index(Request $request)
    {
        $search = trim((string) $request->query('search'));
        $query = $this->ofGym($request)
            ->when($search !== '', fn ($q) => $q->where('name', 'like', "%$search%"))
            ->orderBy('name');

        return $this->rows($request, $query, fn ($rows) => $rows->map(fn ($e) => $this->row($e)));
    }

    public function store(Request $request)
    {
        // Checked before validation: a repeated request would fail on its own name.
        return $this->once($request, function () use ($request) {
            $exercise = Exercise::create($request->validate(Exercise::rules($request->user()->gym_id)));

            return ['id' => $exercise->id];
        });
    }

    public function update(Request $request, int $exercise)
    {
        $row = $this->ofGym($request)->findOrFail($exercise);
        $row->update($request->validate(Exercise::rules($row->gym_id, $row->id)));

        return response()->json(['data' => ['id' => $row->id]]);
    }

    public function destroy(Request $request, int $exercise)
    {
        // Already gone is what the caller wanted.
        $this->ofGym($request)->find($exercise)?->delete();

        return response()->json(['data' => ['id' => $exercise]]);
    }

    private function ofGym(Request $request)
    {
        return Exercise::where('exercises.gym_id', $request->user()->gym_id);
    }

    private function row(Exercise $e): array
    {
        return [
            'id' => $e->id,
            'name' => $e->name,
            'muscle' => $e->muscle,
            'secondary' => $e->secondary_muscles ?? [],
            'equipment' => $e->equipment,
            'difficulty' => $e->difficulty,
            'steps' => $e->steps ?? [],
            'art' => $e->art,
            // Changes with every upload, so the app knows when to fetch it again.
            'media' => $e->media_path ? basename($e->media_path) : null,
            'active' => $e->is_active,
        ];
    }
}
