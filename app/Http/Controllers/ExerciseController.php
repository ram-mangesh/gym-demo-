<?php

namespace App\Http\Controllers;

use App\Models\Exercise;
use Illuminate\Support\Facades\Storage;

class ExerciseController extends Controller
{
    public function __construct()
    {
        abort_if(!has_module_access('exercises'), 403, __('errors.module_access_denied'));
    }

    public function index()
    {
        if (auth()->user()->getCachedPermissions()->contains('view_exercises')) {
            return view('exercises.index');
        } else {
            abort(403, 'You do not have permission to view this page.');
        }
    }

    public function create()
    {
        if (auth()->user()->getCachedPermissions()->contains('add_exercise')) {
            return view('exercises.create');
        } else {
            abort(403, 'You do not have permission to add this exercise.');
        }
    }

    public function edit(Exercise $exercise)
    {   
        if (auth()->user()->getCachedPermissions()->contains('edit_exercise')) {
            return view('exercises.edit', compact('exercise'));
        } else {
            abort(403, 'You do not have permission to edit this exercise.');
        }
    }

    /** The address changes with every upload, so browsers may keep the file. */
    public function media(Exercise $exercise)
    {
        abort_unless(auth()->user()->getCachedPermissions()->contains('view_exercises'), 403);
        abort_unless($exercise->gym_id === gym()?->id, 404);
        abort_unless($exercise->media_path && Storage::disk('private')->exists($exercise->media_path), 404);

        return Storage::disk('private')->response($exercise->media_path, null, [
            'Cache-Control' => 'private, max-age=31536000',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
