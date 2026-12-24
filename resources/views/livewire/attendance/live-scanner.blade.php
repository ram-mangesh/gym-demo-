<div class="min-h-screen bg-gray-50 dark:bg-gray-900 p-3 sm:p-6" x-data="liveQrScanner()" x-init="init()">
    <div class="max-w-7xl mx-auto">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
            <div>
                <h1 class="text-2xl font-bold text-gray-900 dark:text-white">Live Attendance Scanner</h1>
                <p class="text-sm text-gray-500 dark:text-gray-400">Keep this page open and scan member QR codes continuously.</p>
            </div>
            <div class="flex gap-2">
                <button type="button" @click="toggleCamera()" class="px-4 py-2 rounded-lg text-sm font-semibold text-white" :class="scanning ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'">
                    <span x-text="scanning ? 'Stop Camera' : 'Start Camera'"></span>
                </button>
                <a href="{{ route('attendance.members.index') }}" class="px-4 py-2 rounded-lg text-sm font-semibold bg-gray-700 text-white hover:bg-gray-800">Attendance List</a>
            </div>
        </div>

        <div class="grid grid-cols-3 gap-3 mb-5">
            <div class="bg-white dark:bg-gray-800 rounded-xl shadow p-3 sm:p-4 text-center">
                <p class="text-xs sm:text-sm text-gray-500 dark:text-gray-400">Today's Check-ins</p>
                <p class="text-xl sm:text-3xl font-bold text-indigo-600 dark:text-indigo-400">{{ $todayStats['total'] }}</p>
            </div>
            <div class="bg-white dark:bg-gray-800 rounded-xl shadow p-3 sm:p-4 text-center">
                <p class="text-xs sm:text-sm text-gray-500 dark:text-gray-400">Members</p>
                <p class="text-xl sm:text-3xl font-bold text-green-600 dark:text-green-400">{{ $todayStats['members'] }}</p>
            </div>
            <div class="bg-white dark:bg-gray-800 rounded-xl shadow p-3 sm:p-4 text-center">
                <p class="text-xs sm:text-sm text-gray-500 dark:text-gray-400">Staff</p>
                <p class="text-xl sm:text-3xl font-bold text-blue-600 dark:text-blue-400">{{ $todayStats['staff'] }}</p>
            </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-5 gap-5">
            <div class="lg:col-span-3 space-y-5">
                <div class="bg-white dark:bg-gray-800 rounded-2xl shadow overflow-hidden">
                    <div class="p-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
                        <div>
                            <h2 class="font-semibold text-gray-900 dark:text-white">Camera Scanner</h2>
                            <p class="text-xs text-gray-500 dark:text-gray-400">Allow camera access, then show the QR code inside the frame.</p>
                        </div>
                        <div class="flex flex-none items-center gap-2 ml-3 whitespace-nowrap text-xs font-medium" :class="scanning ? 'text-green-600' : 'text-gray-400'">
                            <span class="flex-none w-2.5 h-2.5 rounded-full" :class="scanning ? 'bg-green-500 animate-pulse' : 'bg-gray-400'"></span>
                            <span x-text="scanning ? 'SCANNER LIVE' : 'CAMERA OFF'"></span>
                        </div>
                    </div>

                    <div class="relative bg-black min-h-[320px] sm:min-h-[460px] flex items-center justify-center">
                        <div id="qr-reader" class="w-full" wire:ignore></div>
                        <div x-show="!scanning && !starting" class="absolute inset-0 flex flex-col items-center justify-center text-white bg-gray-950">
                            <svg class="w-16 h-16 mb-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"></path><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
                            <p class="font-semibold">Camera is not running</p>
                            <button type="button" @click="startCamera()" class="mt-4 px-5 py-2 bg-green-600 rounded-lg font-medium hover:bg-green-700">Start Scanner</button>
                        </div>
                        <div x-show="starting" class="absolute inset-0 flex items-center justify-center text-white bg-gray-950/90">
                            <div class="text-center">
                                <div class="w-10 h-10 border-4 border-white border-t-transparent rounded-full animate-spin mx-auto"></div>
                                <p class="mt-3">Starting camera...</p>
                            </div>
                        </div>
                    </div>

                    <div class="p-4 bg-gray-50 dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700">
                        <div class="relative">
                            <input type="search" wire:model.live.debounce.300ms="manualSearch" placeholder="Camera issue? Search member by name, email or phone..." class="w-full rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-white text-sm pr-10">
                            @if(!empty($searchResults))
                                <div class="absolute z-30 left-0 right-0 mt-1 bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-lg shadow-xl overflow-hidden">
                                    @foreach($searchResults as $person)
                                        <button type="button" wire:click="selectManualUser({{ $person['id'] }})" class="w-full flex items-center gap-3 p-3 text-left hover:bg-gray-50 dark:hover:bg-gray-600 border-b last:border-b-0 border-gray-100 dark:border-gray-600">
                                            <img src="{{ asset('storage/' . ($person['profile_photo_path'] ?? '')) }}" onerror="this.src='{{ asset('images/avatar.svg') }}'" class="w-9 h-9 rounded-full object-cover">
                                            <span><span class="block text-sm font-medium text-gray-900 dark:text-white">{{ $person['name'] }}</span><span class="block text-xs text-gray-500 dark:text-gray-300">{{ $person['email'] }}</span></span>
                                        </button>
                                    @endforeach
                                </div>
                            @endif
                        </div>
                    </div>
                </div>

                @if($scanResult)
                    <div wire:key="scan-result-{{ now()->timestamp }}" class="rounded-2xl shadow-lg border-2 p-5 {{ $scanResult['status'] === 'success' ? 'bg-green-50 border-green-500 dark:bg-green-950' : ($scanResult['status'] === 'warning' ? 'bg-yellow-50 border-yellow-500 dark:bg-yellow-950' : 'bg-red-50 border-red-500 dark:bg-red-950') }}">
                        <div class="flex items-start gap-4">
                            <div class="flex-none w-14 h-14 rounded-full flex items-center justify-center text-white {{ $scanResult['status'] === 'success' ? 'bg-green-600' : ($scanResult['status'] === 'warning' ? 'bg-yellow-500' : 'bg-red-600') }}">
                                @if($scanResult['status'] === 'success')
                                    <svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7"></path></svg>
                                @else
                                    <svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 9v2m0 4h.01M5.07 19h13.86a2 2 0 001.73-3L13.73 4a2 2 0 00-3.46 0L3.34 16a2 2 0 001.73 3z"></path></svg>
                                @endif
                            </div>
                            <div class="flex-1">
                                <h3 class="text-xl font-bold {{ $scanResult['status'] === 'success' ? 'text-green-800 dark:text-green-200' : ($scanResult['status'] === 'warning' ? 'text-yellow-800 dark:text-yellow-200' : 'text-red-800 dark:text-red-200') }}">{{ $scanResult['title'] }}</h3>
                                <p class="text-sm mt-1 text-gray-700 dark:text-gray-200">{{ $scanResult['message'] }}</p>
                            </div>
                            <button type="button" wire:click="clearScannedUser" class="text-gray-500 hover:text-gray-900 dark:hover:text-white">&times;</button>
                        </div>

                        @if($scannedUser)
                            <div class="mt-5 bg-white/70 dark:bg-gray-800/60 rounded-xl p-4 flex flex-col sm:flex-row items-center gap-4">
                                <img src="{{ $scannedUser['photo'] }}" onerror="this.src='{{ asset('images/avatar.svg') }}'" class="w-20 h-20 rounded-full object-cover border-4 border-white shadow">
                                <div class="flex-1 text-center sm:text-left">
                                    <p class="text-xl font-bold text-gray-900 dark:text-white">{{ $scannedUser['name'] }}</p>
                                    <p class="text-sm text-gray-500 dark:text-gray-300">{{ $scannedUser['email'] }} &middot; {{ $scannedUser['role'] }}</p>
                                    <p class="mt-1 font-semibold text-gray-900 dark:text-white">Check-in: {{ $scannedUser['check_in_time'] }}</p>
                                </div>
                                @if($scannedUser['membership'])
                                    <div class="text-center sm:text-right">
                                        <span class="inline-flex px-3 py-1 rounded-full text-xs font-bold {{ $scannedUser['membership']['is_expired'] ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800' }}">{{ strtoupper($scannedUser['membership']['status']) }}</span>
                                        <p class="mt-2 text-sm font-medium text-gray-800 dark:text-gray-200">{{ $scannedUser['membership']['plan_name'] }}</p>
                                        <p class="text-xs text-gray-500 dark:text-gray-400">Expires: {{ $scannedUser['membership']['expiry_date'] }}</p>
                                        @if($scannedUser['due_amount'] > 0)
                                            <p class="text-xs font-semibold text-red-600 mt-1">Due: {{ currency_format($scannedUser['due_amount']) }}</p>
                                        @endif
                                    </div>
                                @endif
                            </div>
                        @endif
                    </div>
                @endif
            </div>

            <div class="lg:col-span-2">
                <div class="bg-white dark:bg-gray-800 rounded-2xl shadow overflow-hidden sticky top-4">
                    <div class="p-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
                        <h2 class="font-semibold text-gray-900 dark:text-white">Recent Check-ins</h2>
                        <button type="button" wire:click="refreshStatsAndScans" class="text-xs text-indigo-600 dark:text-indigo-400 hover:underline">Refresh</button>
                    </div>
                    <div class="divide-y divide-gray-100 dark:divide-gray-700 max-h-[650px] overflow-y-auto">
                        @forelse($recentScans as $scan)
                            <div class="p-3 flex items-center gap-3">
                                <img src="{{ $scan['photo'] }}" onerror="this.src='{{ asset('images/avatar.svg') }}'" class="w-11 h-11 rounded-full object-cover bg-gray-100">
                                <div class="flex-1 min-w-0">
                                    <p class="text-sm font-semibold text-gray-900 dark:text-white truncate">{{ $scan['name'] }}</p>
                                    <p class="text-xs text-gray-500 dark:text-gray-400 truncate">{{ $scan['role'] }} &middot; {{ ucfirst($scan['method']) }}</p>
                                </div>
                                <div class="text-right">
                                    <p class="text-sm font-bold text-green-600 dark:text-green-400">{{ $scan['time'] }}</p>
                                    <p class="text-xs text-gray-400">Present</p>
                                </div>
                            </div>
                        @empty
                            <div class="p-10 text-center text-gray-500 dark:text-gray-400">
                                <p>No check-ins today.</p>
                            </div>
                        @endforelse
                    </div>
                </div>
            </div>
        </div>
    </div>

    <div x-show="toast.show" x-transition class="fixed z-50 top-5 left-1/2 -translate-x-1/2 w-[92%] max-w-md rounded-xl shadow-2xl p-4 text-white" :class="toast.status === 'success' ? 'bg-green-600' : (toast.status === 'warning' ? 'bg-yellow-500' : 'bg-red-600')" style="display:none">
        <div class="flex items-center gap-3">
            <div class="text-2xl" x-text="toast.status === 'success' ? '✓' : '!' "></div>
            <div><p class="font-bold" x-text="toast.status === 'success' ? 'Attendance Successful' : (toast.status === 'warning' ? 'Attendance Warning' : 'Scan Failed')"></p><p class="text-sm" x-text="toast.message"></p></div>
        </div>
    </div>

    @script
    <script>
        Alpine.data('liveQrScanner', () => ({
            scanner: null,
            scanning: false,
            starting: false,
            processing: false,
            lastCode: null,
            lastScanAt: 0,
            toast: { show: false, status: 'success', message: '' },

            init() {
                window.addEventListener('scan-feedback', (event) => {
                    const data = Array.isArray(event.detail) ? event.detail[0] : event.detail;
                    this.showToast(data.status, data.message);
                    this.playFeedback(data.status);
                    setTimeout(() => {
                        this.processing = false;
                        this.lastCode = null;
                        this.$wire.clearScannedUser();
                        if (!this.scanning) this.startCamera();
                    }, 3000);
                });

                setTimeout(() => this.startCamera(), 400);
            },

            async startCamera() {
                if (this.scanning || this.starting) return;
                this.starting = true;

                try {
                    if (!window.Html5Qrcode) throw new Error('Scanner library failed to load.');
                    this.scanner = this.scanner || new Html5Qrcode('qr-reader');
                    await this.scanner.start(
                        { facingMode: 'environment' },
                        { fps: 10, qrbox: (w, h) => { const size = Math.floor(Math.min(w, h) * 0.72); return { width: size, height: size }; }, aspectRatio: 1.0 },
                        (decodedText) => this.onScanSuccess(decodedText),
                        () => {}
                    );
                    this.scanning = true;
                } catch (error) {
                    this.showToast('error', error.message || 'Camera permission denied or camera unavailable.');
                } finally {
                    this.starting = false;
                }
            },

            async stopCamera() {
                if (!this.scanner || !this.scanning) return;
                try { await this.scanner.stop(); } catch (e) {}
                this.scanning = false;
            },

            toggleCamera() {
                this.scanning ? this.stopCamera() : this.startCamera();
            },

            onScanSuccess(decodedText) {
                const now = Date.now();
                if (this.processing || (decodedText === this.lastCode && now - this.lastScanAt < 5000)) return;
                this.processing = true;
                this.lastCode = decodedText;
                this.lastScanAt = now;
                this.$wire.processQrCode(decodedText);
            },

            showToast(status, message) {
                this.toast = { show: true, status, message };
                setTimeout(() => { this.toast.show = false; }, 4000);
            },

            playFeedback(status) {
                try {
                    const AudioContext = window.AudioContext || window.webkitAudioContext;
                    const context = new AudioContext();
                    const oscillator = context.createOscillator();
                    const gain = context.createGain();
                    oscillator.connect(gain);
                    gain.connect(context.destination);
                    oscillator.frequency.value = status === 'success' ? 880 : status === 'warning' ? 520 : 220;
                    gain.gain.setValueAtTime(0.18, context.currentTime);
                    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + (status === 'success' ? 0.18 : 0.35));
                    oscillator.start();
                    oscillator.stop(context.currentTime + (status === 'success' ? 0.18 : 0.35));
                } catch (e) {}

                if (navigator.vibrate) navigator.vibrate(status === 'success' ? 120 : [120, 80, 120]);
            },
        }));
    </script>
    @endscript

    <script src="{{ asset('js/html5-qrcode.min.js') }}"></script>
</div>
