@assets
    <link rel="stylesheet" href="{{ asset('css/exercise-library.css') }}">
    <script src="{{ asset('js/exercise-art.js') }}"></script>
@endassets
@php
    $can = fn ($permission) => auth()->user()->getCachedPermissions()->contains($permission);
    // One well-known drawing for each muscle.
    $pictures = ['chest' => 'bench-press', 'shoulders' => 'lateral-raise', 'biceps' => 'bicep-curl', 'abdomen' => 'crunch',
        'obliques' => 'side-plank', 'quads' => 'squat', 'forearm' => 'wrist-curl', 'trapezius' => 'shrug', 'back' => 'lat-pulldown',
        'triceps' => 'tricep-pushdown', 'glutes' => 'hip-thrust', 'hamstrings' => 'lying-leg-curl', 'calves' => 'standing-calf-raise'];
@endphp
<div class="ex p-6 bg-white rounded-lg shadow-lg dark:bg-gray-800">
    @if (session()->has('message'))
        <p class="ex-tag in" style="margin-bottom: 14px;">{{ session('message') }}</p>
    @endif

    <div class="ex-row" style="margin-bottom: 12px;">
        @if($browsing)
            <button type="button" class="ex-btn" wire:click="open('')">← {{ __('exercises.all_muscles') }}</button>
        @endif
        <h3 style="font-size: 18px; font-weight: 700;">{{ $muscle ? __('exercises.muscles.' . $muscle) : __('exercises.pick_muscle') }}</h3>
        <div style="flex: 1 1 200px; max-width: 320px; margin-left: auto;">
            <input type="search" class="ex-input" wire:model.live.debounce.300ms="search"
                placeholder="{{ __('exercises.search') }}" aria-label="{{ __('exercises.search') }}">
        </div>
    </div>

    <div class="ex-row" style="margin-bottom: 18px;">
        @foreach(['' => __('exercises.show_all') . ' ' . ($in + $out), 'in' => '● ' . __('exercises.in_app') . ' ' . $in, 'out' => '● ' . __('exercises.not_in_app') . ' ' . $out] as $value => $label)
            <button type="button" wire:click="$set('show', '{{ $value }}')" aria-pressed="{{ $show === $value ? 'true' : 'false' }}"
                class="ex-btn {{ $show === $value ? 'on' : '' }}"
                @if($show !== $value && $value) style="color: var(--ex-{{ $value === 'in' ? 'green' : 'red' }});" @endif>{{ $label }}</button>
        @endforeach
        <span style="width: 10px;"></span>
        @foreach(\App\Models\Exercise::DIFFICULTIES as $i => $option)
            <button type="button" wire:click="$set('level', '{{ $level === $option ? '' : $option }}')"
                aria-pressed="{{ $level === $option ? 'true' : 'false' }}" class="ex-btn {{ $level === $option ? 'on' : '' }}">
                {{ str_repeat('★', $i + 1) }} {{ __('exercises.difficulties.' . $option) }}
            </button>
        @endforeach
    </div>

    @if(!$browsing)
        <div class="ex-grid" wire:key="tiles">
            @foreach(\App\Models\Exercise::MUSCLES as $option)
                <button type="button" class="ex-card" wire:click="open('{{ $option }}')" wire:key="tile-{{ $option }}">
                    <x-exercise-picture :art="$pictures[$option]" />
                    <span class="ex-name" style="font-size: 16px;">{{ __('exercises.muscles.' . $option) }}</span>
                    <span class="ex-foot">
                        <span class="ex-tag in">{{ $tiles[$option]['in'] ?? 0 }} {{ __('exercises.in_app') }}</span>
                        @if($tiles[$option]['out'] ?? 0)
                            <span class="ex-tag out">{{ $tiles[$option]['out'] }} {{ __('exercises.not_in_app') }}</span>
                        @endif
                    </span>
                </button>
            @endforeach
        </div>
    @else
        <div class="ex-grid" wire:key="cards">
            @if($can('add_exercise') && $show !== 'in')
                <a class="ex-card new {{ $total ? '' : 'out' }}" wire:key="new"
                    href="{{ route('exercises.create', array_filter(['muscle' => $muscle, 'name' => $total ? null : trim($search)])) }}">
                    <span style="font-size: 34px; line-height: 1;">+</span>
                    <span class="ex-name">{{ $total || trim($search) === '' ? __('exercises.new') : __('exercises.create_named', ['name' => trim($search)]) }}</span>
                    @if(!$total && trim($search) !== '')
                        <span class="ex-tag out">{{ __('exercises.not_in_app') }}</span>
                    @endif
                </a>
            @endif

            @foreach($cards as $card)
                @php($own = $card['own'])
                @php($isIn = $card['state'] === \App\Services\ExerciseCatalog::IN_APP)
                <div class="ex-card {{ $isIn ? 'in' : 'out' }}"
                    wire:key="card-{{ $own ? "own-{$own->id}-" . basename((string) $own->media_path) . $own->art : $card['state'] . '-' . $card['name'] }}">
                    <x-exercise-picture :art="$card['art']" :exercise="$own" />
                    <span class="ex-name">{{ $card['name'] }}</span>
                    <x-exercise-stars :level="$card['difficulty']" />
                    <span class="ex-sub">{{ $muscle ? '' : __('exercises.muscles.' . $card['muscle']) . ' · ' }}{{ __('exercises.equipments.' . $card['equipment']) }}</span>
                    <span><span class="ex-tag {{ $isIn ? 'in' : 'out' }}">{{ $isIn ? '✓ ' . __('exercises.in_app') : __('exercises.not_in_app') }}</span></span>
                    <span class="ex-foot" style="width: 100%;">
                        @if($own)
                            @if($can('edit_exercise'))
                                <button type="button" class="ex-btn {{ $isIn ? '' : 'add' }}" wire:click="toggle({{ $own->id }})" wire:loading.attr="disabled">
                                    {{ $isIn ? __('exercises.hide') : __('exercises.show') }}
                                </button>
                                <a class="ex-btn" href="{{ route('exercises.edit', $own) }}">{{ __('common.edit') }}</a>
                            @endif
                            @if($can('delete_exercise'))
                                <button type="button" class="ex-btn" wire:click="confirmDelete({{ $own->id }})">{{ __('common.delete') }}</button>
                            @endif
                        @elseif(!$isIn && $can('add_exercise'))
                            <button type="button" class="ex-btn add" wire:click="add(@js($card['name']))" wire:loading.attr="disabled">+ {{ __('exercises.add_to_app') }}</button>
                        @endif
                    </span>
                </div>
            @endforeach
        </div>

        @if(!$total)
            <p class="ex-sub" style="margin-top: 14px;">{{ __('exercises.none_found') }}</p>
        @endif
        @if($total > $limit)
            <p style="margin-top: 18px; text-align: center;">
                <button type="button" class="ex-btn" wire:click="more">{{ __('exercises.more_art') }} ({{ $total - $limit }})</button>
            </p>
        @endif
    @endif

    <p class="ex-sub" style="margin-top: 18px;">
        {{ __('exercises.art_credit') }}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener" style="text-decoration: underline;">CC BY-SA 4.0</a>
    </p>
</div>
