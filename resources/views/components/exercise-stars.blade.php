@props(['level'])
@php($stars = array_search($level, \App\Models\Exercise::DIFFICULTIES, true) + 1)
<span class="ex-stars" role="img" aria-label="{{ __('exercises.difficulties.' . $level) }}"
    title="{{ __('exercises.difficulties.' . $level) }}">{{ str_repeat('★', $stars) }}{{ str_repeat('☆', 3 - $stars) }}</span>
