<?php

namespace App\Models;

use App\Models\Traits\BelongsToGym;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

/**
 * An exercise a gym adds to the ones built into the mobile app. The muscle,
 * equipment and difficulty values are the app's own ids: do not rename them.
 */
class Exercise extends Model
{
    use BelongsToGym;

    public const MUSCLES = [
        'chest', 'shoulders', 'biceps', 'abdomen', 'obliques', 'quads', 'forearm',
        'trapezius', 'back', 'triceps', 'glutes', 'hamstrings', 'calves',
    ];

    public const EQUIPMENT = [
        'Barbell', 'Dumbbell', 'Cable', 'Machine', 'Bodyweight', 'Weighted', 'Band', 'Kettlebell', 'Rings', 'Other',
    ];

    public const DIFFICULTIES = ['Beginner', 'Intermediate', 'Advanced'];

    protected $fillable = [
        'name',
        'muscle',
        'secondary_muscles',
        'equipment',
        'difficulty',
        'steps',
        'art',
        'media_path',
        'is_active',
    ];

    protected $casts = [
        'secondary_muscles' => 'array',
        'steps' => 'array',
        'is_active' => 'boolean',
    ];

    /** Shared by the web form and the mobile API. */
    public static function rules(int $gymId, ?int $ignore = null): array
    {
        return [
            'name' => [
                'required', 'string', 'min:2', 'max:100',
                Rule::unique('exercises', 'name')->where('gym_id', $gymId)->ignore($ignore),
            ],
            'muscle' => ['required', Rule::in(self::MUSCLES)],
            'secondary_muscles' => ['nullable', 'array'],
            'secondary_muscles.*' => ['distinct', Rule::in(self::MUSCLES)],
            'equipment' => ['required', Rule::in(self::EQUIPMENT)],
            'difficulty' => ['required', Rule::in(self::DIFFICULTIES)],
            'steps' => ['nullable', 'array', 'max:20'],
            'steps.*' => ['string', 'max:500'],
            'art' => ['nullable', 'string', Rule::in(self::arts())],
            'is_active' => ['boolean'],
        ];
    }

    /** Names of the drawings that both the web portal and the app have. */
    public static function arts(): array
    {
        return array_map(fn ($file) => basename($file, '.txt'), glob(public_path('exercise-art/*.txt')));
    }

    /** One instruction per line, without the empty ones. */
    public static function stepsFrom(?string $text): array
    {
        return array_values(array_filter(array_map('trim', preg_split('/\R/', (string) $text)), 'strlen'));
    }

    protected static function booting()
    {
        static::creating(function (Exercise $exercise) {
            $exercise->gym_id ??= gym()?->id;
        });
        static::saving(function (Exercise $exercise) {
            // The main muscle is not also a secondary one.
            $exercise->secondary_muscles = array_values(
                array_diff($exercise->secondary_muscles ?? [], [$exercise->muscle])
            );
            $exercise->steps ??= [];
            $exercise->art = $exercise->art ?: null;
        });
        static::updated(function (Exercise $exercise) {
            if ($exercise->wasChanged('media_path')) {
                self::deleteMedia($exercise->getOriginal('media_path'));
            }
        });
        static::deleted(fn (Exercise $exercise) => self::deleteMedia($exercise->media_path));
    }

    private static function deleteMedia(?string $path): void
    {
        if ($path) {
            Storage::disk('private')->delete($path);
        }
    }
}
