<?php

namespace App\Livewire\Exercise;

use App\Models\Exercise;
use App\Services\ExerciseCatalog;
use Jantinnerezo\LivewireAlert\LivewireAlert;
use Livewire\Attributes\Url;
use Livewire\Component;

/** Muscle tiles, and the exercises of one muscle as green and red cards. */
class ExerciseLibrary extends Component
{
    use LivewireAlert;

    private const PAGE = 60;

    #[Url]
    public $muscle = '';
    public $search = '';
    /** '', 'in' or 'out' of the app. */
    public $show = '';
    public $level = '';
    public $limit = self::PAGE;

    protected $listeners = ['deleteExercise'];

    public function mount()
    {
        $this->allow('view_exercises');
        if (!in_array($this->muscle, Exercise::MUSCLES, true)) {
            $this->muscle = '';
        }
    }

    public function updated()
    {
        $this->limit = self::PAGE;
    }

    public function open($muscle)
    {
        $this->reset('search', 'show', 'level', 'limit');
        $this->muscle = in_array($muscle, Exercise::MUSCLES, true) ? $muscle : '';
    }

    public function more()
    {
        $this->limit += self::PAGE;
    }

    /** Adds one of the suggested exercises as it is. */
    public function add($name)
    {
        $this->allow('add_exercise');
        $new = ExerciseCatalog::suggestion((string) $name);
        abort_if(!$new, 404);

        // A double click must not fail on its own name.
        Exercise::firstOrCreate(['name' => $new['name']], [
            'muscle' => $new['muscle'],
            'secondary_muscles' => $new['secondary'],
            'equipment' => $new['equipment'],
            'difficulty' => $new['difficulty'],
            'art' => $new['art'],
            'steps' => $new['steps'],
        ]);
        $this->alert('success', __('exercises.added', ['name' => $new['name']]));
    }

    public function toggle($id)
    {
        $this->allow('edit_exercise');
        $exercise = Exercise::findOrFail($id);
        $exercise->update(['is_active' => !$exercise->is_active]);
    }

    public function confirmDelete($id)
    {
        $this->allow('delete_exercise');
        $this->alert('warning', __('exercises.confirm_delete'), [
            'position' => 'center',
            'timer' => null,
            'toast' => false,
            'text' => __('exercises.confirm_delete_text'),
            'showConfirmButton' => true,
            'confirmButtonText' => __('common.confirm'),
            'onConfirmed' => 'deleteExercise',
            'showCancelButton' => true,
            'allowOutsideClick' => false,
            'data' => ['exercise_id' => $id],
        ]);
    }

    public function deleteExercise($data)
    {
        $this->allow('delete_exercise');
        Exercise::findOrFail($data['exercise_id'])->delete();
        $this->alert('success', __('exercises.deleted'));
    }

    private function allow(string $permission): void
    {
        abort_if(
            !has_module_access('exercises') || !auth()->user()->getCachedPermissions()->contains($permission),
            403
        );
    }

    public function render()
    {
        $library = ExerciseCatalog::library();
        $words = preg_split('/[\s-]+/', mb_strtolower(trim($this->search)), -1, PREG_SPLIT_NO_EMPTY);
        $inApp = fn ($e) => $e['state'] === ExerciseCatalog::IN_APP;

        $found = $library
            ->when($this->muscle, fn ($c) => $c->where('muscle', $this->muscle))
            ->when($this->level, fn ($c) => $c->where('difficulty', $this->level))
            ->when($words, fn ($c) => $c->filter(fn ($e) => collect($words)->every(
                fn ($w) => str_contains(mb_strtolower($e['name']), $w)
            )));
        $rows = $found->when($this->show, fn ($c) => $c->filter(fn ($e) => $inApp($e) === ($this->show === 'in')));

        return view('livewire.exercise.exercise-library', [
            'tiles' => $library->groupBy('muscle')->map(fn ($c) => [
                'in' => $c->filter($inApp)->count(),
                'out' => $c->reject($inApp)->count(),
            ]),
            // The tiles make way for cards as soon as anything is chosen.
            'browsing' => $this->muscle || $words || $this->show || $this->level,
            'cards' => $rows->take($this->limit),
            'total' => $rows->count(),
            'in' => $found->filter($inApp)->count(),
            'out' => $found->reject($inApp)->count(),
        ]);
    }
}
