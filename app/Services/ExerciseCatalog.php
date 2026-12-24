<?php

namespace App\Services;

use App\Models\Exercise;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

/**
 * Everything an admin can see in the exercise library: what the mobile app has
 * built in, what the gym added, and common exercises the app does not have yet.
 */
class ExerciseCatalog
{
    /** In everyone's app. */
    public const IN_APP = 'in_app';
    /** The gym's own, switched off. */
    public const HIDDEN = 'hidden';
    /** Ready to add with one click. */
    public const MISSING = 'missing';

    private static array $files = [];

    /** The app's own list. Export it again when lib/catalog/exercise_catalog.dart changes. */
    public static function builtIn(): array
    {
        return self::read('app-exercises');
    }

    /** Common exercises that the app does not have. */
    public static function suggestions(): array
    {
        return self::read('exercise-suggestions');
    }

    public static function suggestion(string $name): ?array
    {
        return collect(self::suggestions())->firstWhere('name', $name);
    }

    public static function isBuiltIn(string $name): bool
    {
        return in_array(self::key($name), array_map(fn ($e) => self::key($e['name']), self::builtIn()), true);
    }

    /** @return Collection<int, array> red ones first, because those can be acted on */
    public static function library(): Collection
    {
        $own = Exercise::orderBy('name')->get();
        $taken = $own->map(fn (Exercise $e) => self::key($e->name))->flip();

        return $own->map(fn (Exercise $e) => [
            'name' => $e->name,
            'muscle' => $e->muscle,
            'equipment' => $e->equipment,
            'difficulty' => $e->difficulty,
            'art' => $e->art,
            'own' => $e,
            'state' => $e->is_active ? self::IN_APP : self::HIDDEN,
        ])
            ->concat(collect(self::suggestions())
                ->reject(fn ($e) => $taken->has(self::key($e['name'])))
                ->map(fn ($e) => $e + ['own' => null, 'state' => self::MISSING]))
            ->concat(collect(self::builtIn())->map(fn ($e) => $e + ['own' => null, 'state' => self::IN_APP]))
            ->sortBy(fn ($e) => $e['state'] === self::IN_APP ? 1 : 0)
            ->values();
    }

    /** What the form fills in when an animation is chosen: the first exercise that uses it. */
    public static function artDetails(): array
    {
        $details = [];
        foreach ([...self::builtIn(), ...self::suggestions()] as $e) {
            $details[$e['art']] ??= ['equipment' => $e['equipment'], 'difficulty' => $e['difficulty'], 'muscles' => []];
            $details[$e['art']]['muscles'][$e['muscle']] = $e['muscle'];
        }

        return array_map(fn ($d) => ['muscles' => array_values($d['muscles'])] + $d, $details);
    }

    /** Spelling differences such as "Push-up" and "Push Up" are the same exercise. */
    private static function key(string $name): string
    {
        return Str::of($name)->lower()->replaceMatches('/[^\pL\pN]+/u', '')->toString();
    }

    private static function read(string $file): array
    {
        return self::$files[$file] ??= json_decode(
            file_get_contents(resource_path("data/$file.json")), true, 512, JSON_THROW_ON_ERROR
        );
    }
}
