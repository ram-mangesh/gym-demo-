@props(['art' => null, 'exercise' => null])
{{-- The gym's own GIF, or else the drawing. Needs js/exercise-art.js. --}}
<span class="ex-pic" wire:ignore>
    @if($exercise?->media_path)
        <img src="{{ route('exercises.media', ['exercise' => $exercise, 'v' => basename($exercise->media_path)]) }}" alt="" loading="lazy">
    @elseif($art)
        <svg x-data="exerciseDrawing('{{ asset('exercise-art') }}', @js($art))" viewBox="0 0 512 512" aria-hidden="true">
            <path :d="path" fill="currentColor" fill-rule="evenodd"></path>
        </svg>
    @endif
</span>
