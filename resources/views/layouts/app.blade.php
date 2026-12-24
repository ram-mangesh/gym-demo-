<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <meta name="csrf-token" content="{{ csrf_token() }}">

        <title>{{ global_settings()->app_name }}</title>

        <!-- Fonts -->
        <link rel="preconnect" href="https://fonts.bunny.net">
        <link href="https://fonts.bunny.net/css?family=figtree:400,500,600&display=swap" rel="stylesheet" />

        <!-- Scripts -->
        @vite(['resources/css/app.css', 'resources/js/app.js'])

        <!-- Styles -->
        @livewireStyles
    </head>
    <body  x-data="{ page: 'ecommerce', 'loaded': true, 'darkMode': true, 'stickyMenu': false, 'sidebarToggle': false, 'scrollTop': false }"
    x-init="
         darkMode = JSON.parse(localStorage.getItem('darkMode'));
         $watch('darkMode', value => localStorage.setItem('darkMode', JSON.stringify(value)))"
    :class="{'dark text-bodydark bg-boxdark-2': darkMode === true}">
        
      <!-- ===== Preloader Start ===== -->
      <div
        x-show="loaded"
        x-init="window.addEventListener('DOMContentLoaded', () => {setTimeout(() => loaded = false, 500)})"
        class="fixed left-0 top-0 z-999999 flex h-screen w-screen items-center justify-center bg-white dark:bg-black">
        <div class="h-16 w-16 animate-spin rounded-full border-4 border-solid border-primary border-t-transparent"></div>
      </div>
    
      <!-- ===== Preloader End ===== -->

      <!-- ===== Page Wrapper Start ===== -->
      <div class="flex h-screen overflow-hidden">
        <!-- ===== Sidebar Start ===== -->

        @if(auth()->user()->hasRole('super-admin'))
          @livewire('superadmin-sidebar')
        @else
          @livewire('sidebar')
        @endif
        <!-- ===== Sidebar End ===== -->

        <!-- ===== Content Area Start ===== -->
        <div
          class="relative flex flex-1 flex-col overflow-y-auto overflow-x-hidden dark:bg-black"
        >
          <!-- ===== Header Start ===== -->
          @livewire('header')
          <!-- ===== Header End ===== -->

          @if($login = session('new_login'))
            {{-- Shown once: the password is stored only as a hash. --}}
            <div role="status" class="p-6 bg-white rounded-lg shadow-lg dark:bg-gray-800 dark:text-white" style="margin: 16px; border: 2px solid #15803d;">
              <p class="font-semibold">{{ __('members.new_login', ['name' => $login['name']]) }}</p>
              <p class="text-sm" style="margin-top: 6px;">{{ __('members.email') }}: <b>{{ $login['email'] }}</b></p>
              <p class="text-sm">{{ __('members.password') }}: <b style="font-family: monospace; font-size: 18px; user-select: all;">{{ $login['password'] }}</b></p>
              <p class="text-sm" style="margin-top: 6px;">{{ __('members.new_login_hint') }}</p>
            </div>
          @endif

          @yield('content')
        
        </div>
        <!-- ===== Content Area End ===== -->
      </div>
      <!-- ===== Page Wrapper End ===== -->

      @stack('modals')

      @livewireScripts
      <x-livewire-alert::scripts />
    </body>
</html>
