<?php

namespace App\Http\Controllers;

class DashboardController extends Controller
{
    public function index()
    {
        // Members have no dashboard. Signing in brings everybody here first.
        if (!auth()->user()->getCachedPermissions()->contains('view_dashboard')) {
            return redirect()->route('profile');
        }

        return view('dashboard.index');
    }
} 