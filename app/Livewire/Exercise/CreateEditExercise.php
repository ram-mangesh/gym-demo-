<?php

namespace App\Livewire\Exercise;

use App\Models\Exercise;
use App\Services\ExerciseCatalog;
use Illuminate\Validation\ValidationException;
use Livewire\Attributes\Locked;
use Livewire\Component;
use Livewire\WithFileUploads;

class CreateEditExercise extends Component
{
    use WithFileUploads;

    /** What PHP accepts by default (upload_max_filesize), in kilobytes. */
    private const MAX_UPLOAD = 2048;

    #[Locked]
    public $exerciseId;
    public $name = '';
    public $muscle = '';
    public $secondary_muscles = [];
    public $equipment = '';
    public $difficulty = 'Beginner';
    public $steps = '';
    public $is_active = true;
    public $art = '';
    /** A new picture or GIF, not saved yet. */
    public $upload;
    public $removeMedia = false;

    public function mount($exerciseId = null)
    {
        if ($exerciseId) {
            $exercise = Exercise::findOrFail($exerciseId);
            $this->exerciseId = $exercise->id;
            $this->fill($exercise->only(['name', 'muscle', 'equipment', 'difficulty', 'is_active']));
            $this->art = $exercise->art ?? '';
            $this->secondary_muscles = $exercise->secondary_muscles ?? [];
            $this->steps = implode("\n", $exercise->steps ?? []);
        } else {
            // Set by the library: the muscle that was open, and what was searched for.
            $muscle = request()->query('muscle');
            $this->muscle = in_array($muscle, Exercise::MUSCLES, true) ? $muscle : '';
            $name = request()->query('name');
            $this->name = is_string($name) ? mb_substr($name, 0, 100) : '';
        }
    }

    protected function rules()
    {
        return ['upload' => ['nullable', 'image', 'mimes:gif,webp,png,jpg,jpeg', 'max:' . self::MAX_UPLOAD]];
    }

    public function updatedUpload()
    {
        try {
            $this->validateOnly('upload');
        } catch (ValidationException $e) {
            // Without this the form would try to preview the rejected file.
            $this->upload = null;
            throw $e;
        }
    }

    public function removeUpload()
    {
        $this->upload = null;
        $this->removeMedia = true;
    }

    public function save()
    {
        $permission = $this->exerciseId ? 'edit_exercise' : 'add_exercise';
        abort_if(!has_module_access('exercises') || !auth()->user()->getCachedPermissions()->contains($permission), 403);

        $this->validate();

        // The form holds the steps as text, the rules check them as a list.
        $data = validator(
            ['name' => trim($this->name), 'steps' => Exercise::stepsFrom($this->steps)] + $this->only([
                'muscle', 'secondary_muscles', 'equipment', 'difficulty', 'is_active', 'art',
            ]),
            Exercise::rules(gym()->id, $this->exerciseId),
            ['steps.*.max' => __('exercises.step_too_long')]
        )->validate();

        $old = $this->exerciseId ? Exercise::findOrFail($this->exerciseId) : null;
        if ($data['name'] !== $old?->name && ExerciseCatalog::isBuiltIn($data['name'])) {
            throw ValidationException::withMessages(['name' => __('exercises.already_built_in')]);
        }

        if ($this->upload) {
            $data['media_path'] = $this->upload->store('exercises/' . gym()->id, 'private');
        } elseif ($this->removeMedia) {
            $data['media_path'] = null;
        }

        $old ? $old->update($data) : Exercise::create($data);

        session()->flash('message', $this->exerciseId ? __('exercises.updated') : __('exercises.created'));

        return $this->redirect(route('exercises.index', ['muscle' => $data['muscle']]));
    }

    public function render()
    {
        return view('livewire.exercise.create-edit-exercise', [
            'arts' => ExerciseCatalog::artDetails(),
            'saved' => $this->exerciseId && !$this->removeMedia ? Exercise::find($this->exerciseId) : null,
        ]);
    }
}
