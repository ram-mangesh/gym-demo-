<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use App\Models\Package;
use App\Models\GymPackageSubscription;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

class ExpireActivePackages extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'app:expire-active-packages';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Command description';

    /**
     * Execute the console command.
     */
    public function handle()
    {
        $default = Package::where('package_type', 'default')->first();
        if (!$default) {
            $this->error('There is no default package to move gyms to.');

            return self::FAILURE;
        }

        // Without an end date a package does not run out.
        $expired = GymPackageSubscription::where('is_active', 1)
            ->where('ends_on', '<', now())
            ->whereHas('package', fn ($query) => $query->whereIn('package_type', ['standard', 'trial']))
            ->get();

        foreach ($expired as $subscription) {
            DB::transaction(function () use ($subscription, $default) {
                $subscription->update(['is_active' => false]);

                // A gym that already bought its next package keeps that one.
                $hasAnother = GymPackageSubscription::where('gym_id', $subscription->gym_id)
                    ->where('is_active', 1)
                    ->where(fn ($query) => $query->whereNull('ends_on')->orWhere('ends_on', '>', now()))
                    ->exists();

                if (!$hasAnother) {
                    GymPackageSubscription::create([
                        'gym_id' => $subscription->gym_id,
                        'package_id' => $default->id,
                        'starts_on' => now(),
                        'is_active' => true,
                        'status' => 'completed',
                        'billing_cycle' => 'free',
                    ]);
                }
            });
            Cache::forget('active_package_subscription_' . $subscription->gym_id);
        }

        $this->info('Expired ' . $expired->count() . ' subscriptions');

        return self::SUCCESS;
    }
}
