@extends('layouts.app')
@section('content')
    <h2 class="font-semibold text-xl text-gray-800 leading-tight px-4 sm:px-6 lg:px-8 py-4 dark:text-white">
        {{ __('exercises.title') }}
    </h2>
    <p class="px-4 sm:px-6 lg:px-8 text-sm text-gray-500 dark:text-gray-400">{{ __('exercises.intro') }}</p>

    <div class="py-4">
        <div class="max-w-full mx-auto sm:px-6 lg:px-8">
            @livewire('exercise.exercise-library')
        </div>
    </div>
@endsection
