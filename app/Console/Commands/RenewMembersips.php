<?php

namespace App\Console\Commands;

use App\Models\Gym;
use App\Models\UserMembership;
use Illuminate\Console\Command;

class RenewMembersips extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'app:renew-memberships';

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
        $failed = false;
        $gyms = Gym::select('id', 'name')->get();

        foreach ($gyms as $gym) {
            $date = now($gym->timezone);

            $memberships = UserMembership::where('auto_renewal', 1)
            // A cancelled or suspended plan must not be billed again.
            ->where('membership_status', 'active')
            ->whereDate('next_renewal_date', '=', $date->format('Y-m-d'))
            ->where('gym_id', $gym->id)
            ->whereDoesntHave('childMembership')
            ->get();

            foreach ($memberships as $membership) {
                try {
                    $membership->renew();
                    $this->info('USER MEMBERSHIP ID: ' . $membership->id . ' Renewed');
                } catch (\Throwable $e) {
                    // One broken plan must not stop everyone else's renewal.
                    report($e);
                    $this->error('USER MEMBERSHIP ID: ' . $membership->id . ' Failed');
                    $failed = true;
                }
            }
        }

        return $failed ? self::FAILURE : self::SUCCESS;
    }
}
