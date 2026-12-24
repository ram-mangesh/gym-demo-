@assets
    <link rel="stylesheet" href="{{ asset('css/exercise-library.css') }}">
    <script src="{{ asset('js/exercise-art.js') }}"></script>
@endassets
<div class="ex p-6 bg-white rounded-lg shadow-lg dark:bg-gray-800">
    <form wire:submit="save" x-data="exerciseForm($wire, @js($arts))">
        <div class="space-y-6">
            <section>
                <h3 class="ex-step">1. {{ __('exercises.muscle') }}</h3>
                <div class="ex-row">
                    @foreach(\App\Models\Exercise::MUSCLES as $option)
                        <button type="button" class="ex-btn" :class="$wire.muscle === '{{ $option }}' && 'on'"
                            :aria-pressed="$wire.muscle === '{{ $option }}'" @click="pickMuscle('{{ $option }}')">{{ __('exercises.muscles.' . $option) }}</button>
                    @endforeach
                </div>
                @error('muscle') <span class="ex-error">{{ $message }}</span> @enderror
            </section>

            <section>
                <h3 class="ex-step">2. {{ __('exercises.animation') }}</h3>
                @if($upload || $saved?->media_path)
                    <div wire:key="own-media-{{ $upload ? 'new' : 'saved' }}">
                        <span class="ex-pic" style="width: 200px; height: 200px;">
                            <img src="{{ $upload ? $upload->temporaryUrl() : route('exercises.media', ['exercise' => $saved, 'v' => basename($saved->media_path)]) }}" alt="">
                        </span>
                        <button type="button" class="ex-btn" style="margin-top: 8px;" wire:click="removeUpload">{{ __('exercises.remove_upload') }}</button>
                    </div>
                @else
                    <div wire:key="art-picker" wire:ignore>
                        <div class="ex-row" style="margin-bottom: 10px;">
                            <input type="search" class="ex-input" style="max-width: 320px;" x-model.debounce.200ms="search" @input="limit = 18"
                                @keydown.enter.prevent placeholder="{{ __('exercises.search_art') }}" aria-label="{{ __('exercises.search_art') }}">
                            <button type="button" class="ex-btn" :class="all && 'on'" :aria-pressed="all" @click="all = !all; limit = 18">{{ __('exercises.every_animation') }}</button>
                        </div>
                        <div class="ex-grid small">
                            <template x-for="art in matches.slice(0, limit)" :key="art">
                                <button type="button" class="ex-card" :class="$wire.art === art && 'on'" :aria-pressed="$wire.art === art" @click="pickArt(art)">
                                    <span class="ex-pic">
                                        <svg x-data="exerciseDrawing('{{ asset('exercise-art') }}', art)" viewBox="0 0 512 512" aria-hidden="true">
                                            <path :d="path" fill="currentColor" fill-rule="evenodd"></path>
                                        </svg>
                                    </span>
                                    <span class="ex-name" x-text="label(art)"></span>
                                </button>
                            </template>
                        </div>
                        <p class="ex-sub" x-show="matches.length === 0">{{ __('exercises.no_art_found') }}</p>
                        <button type="button" class="ex-btn" style="margin-top: 10px;" x-show="matches.length > limit" @click="limit += 18">{{ __('exercises.more_art') }}</button>
                        <p class="ex-sub" style="margin-top: 8px;">
                            {{ __('exercises.art_credit') }}
                            <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener" style="text-decoration: underline;">CC BY-SA 4.0</a>
                        </p>
                    </div>
                @endif
                <label class="ex-btn" style="display: inline-block; margin-top: 10px; cursor: pointer;">
                    {{ __('exercises.upload') }}
                    <input type="file" wire:model="upload" id="upload" accept=".gif,.webp,.png,.jpg,.jpeg" class="sr-only">
                </label>
                <span wire:loading wire:target="upload" class="ex-sub">{{ __('exercises.uploading') }}</span>
                @error('upload') <span class="ex-error">{{ $message }}</span> @enderror
                @error('art') <span class="ex-error">{{ $message }}</span> @enderror
            </section>

            <section>
                <h3 class="ex-step">3. {{ __('exercises.name') }}</h3>
                <input type="text" id="name" class="ex-input" style="max-width: 480px;" wire:model="name" @input="named = true"
                    placeholder="{{ __('exercises.name_placeholder') }}" aria-label="{{ __('exercises.name') }}">
                @error('name') <span class="ex-error">{{ $message }}</span> @enderror
            </section>

            <section>
                <h3 class="ex-step">4. {{ __('exercises.equipment') }}</h3>
                <div class="ex-row">
                    @foreach(\App\Models\Exercise::EQUIPMENT as $option)
                        <button type="button" class="ex-btn" :class="$wire.equipment === '{{ $option }}' && 'on'"
                            :aria-pressed="$wire.equipment === '{{ $option }}'" @click="$wire.equipment = '{{ $option }}'">{{ __('exercises.equipments.' . $option) }}</button>
                    @endforeach
                </div>
                @error('equipment') <span class="ex-error">{{ $message }}</span> @enderror
            </section>

            <section>
                <h3 class="ex-step">5. {{ __('exercises.difficulty') }}</h3>
                <div class="ex-row">
                    @foreach(\App\Models\Exercise::DIFFICULTIES as $i => $option)
                        <button type="button" class="ex-btn" :class="$wire.difficulty === '{{ $option }}' && 'on'"
                            :aria-pressed="$wire.difficulty === '{{ $option }}'" @click="$wire.difficulty = '{{ $option }}'">
                            {{ str_repeat('★', $i + 1) }} {{ __('exercises.difficulties.' . $option) }}
                        </button>
                    @endforeach
                </div>
                @error('difficulty') <span class="ex-error">{{ $message }}</span> @enderror
            </section>

            <details @if($exerciseId || $errors->hasAny(['steps', 'steps.*', 'secondary_muscles.*'])) open @endif>
                <summary class="ex-step" style="cursor: pointer;">{{ __('exercises.optional') }}</summary>
                <p class="ex-sub" style="margin-bottom: 8px;">{{ __('exercises.secondary_muscles') }}</p>
                <div class="ex-row">
                    @foreach(\App\Models\Exercise::MUSCLES as $option)
                        <button type="button" class="ex-btn" x-show="$wire.muscle !== '{{ $option }}'" :class="also('{{ $option }}') && 'on'"
                            :aria-pressed="also('{{ $option }}')" @click="toggleAlso('{{ $option }}')">{{ __('exercises.muscles.' . $option) }}</button>
                    @endforeach
                </div>
                @error('secondary_muscles.*') <span class="ex-error">{{ $message }}</span> @enderror
                <label for="steps" class="ex-sub" style="display: block; margin: 16px 0 8px;">{{ __('exercises.steps') }}. {{ __('exercises.steps_hint') }}</label>
                <textarea wire:model="steps" id="steps" rows="4" class="ex-input"></textarea>
                @error('steps') <span class="ex-error">{{ $message }}</span> @enderror
                @error('steps.*') <span class="ex-error">{{ $message }}</span> @enderror
            </details>

            <div class="ex-row">
                @foreach([1 => __('exercises.in_app'), 0 => __('exercises.not_in_app')] as $value => $label)
                    <button type="button" class="ex-btn" :aria-pressed="!!$wire.is_active === {{ $value ? 'true' : 'false' }}"
                        :style="!!$wire.is_active === {{ $value ? 'true' : 'false' }} && 'color:#fff;background:{{ $value ? '#15803d' : '#b91c1c' }}'"
                        @click="$wire.is_active = {{ $value ? 'true' : 'false' }}">{{ $label }}</button>
                @endforeach
                <button type="submit" class="ex-btn on" style="margin-left: auto; padding: 10px 24px; font-size: 15px;"
                    wire:loading.attr="disabled" wire:target="upload, save">{{ $exerciseId ? __('exercises.update') : __('exercises.create') }}</button>
            </div>
        </div>
    </form>
</div>
