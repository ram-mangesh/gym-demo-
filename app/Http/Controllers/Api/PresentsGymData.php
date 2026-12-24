<?php

namespace App\Http\Controllers\Api;

use App\Models\Message;
use App\Models\UserMembership;

/** Queries and JSON shapes shared by the member and staff APIs. */
trait PresentsGymData
{
    /** Memberships of the given users, newest start date first. */
    protected function memberships(array $userIds)
    {
        return UserMembership::with(UserMembership::defaultEagerLoad())
            ->whereIn('user_id', $userIds)
            ->orderByDesc('membership_start_date')
            ->orderByDesc('id')
            ->get();
    }

    /** The active membership, else the most recent one that has started. */
    protected function currentMembership($memberships): ?UserMembership
    {
        $status = fn ($m) => strtolower((string) $m->membership_status);

        return $memberships->first(fn ($m) => $status($m) === 'active')
            ?? $memberships->first(fn ($m) => $status($m) !== 'upcoming')
            ?? $memberships->first();
    }

    protected function weeklySlots(): array
    {
        return ['availableTimeSlots' => fn ($q) => $q
            ->where('type', 'weekly')
            ->where('status', 'active')
            ->with('instructor')
            ->orderBy('day_of_week')
            ->orderBy('start_time')];
    }

    /** @param \Illuminate\Support\Collection $enrolled ids of the user's own slots */
    protected function classRows($classes, $enrolled)
    {
        return $classes->map(fn ($class) => [
            'id' => $class->id,
            'name' => $class->name,
            'description' => $class->description,
            'duration_minutes' => $class->duration,
            'slots' => $class->availableTimeSlots->map(fn ($slot) => [
                'id' => $slot->id,
                'day_of_week' => $slot->day_of_week,
                'start' => $slot->start_time->format('H:i'),
                'end' => $slot->end_time->format('H:i'),
                'trainer' => $slot->instructor?->name,
                'enrolled' => $enrolled->contains($slot->id),
            ])->values(),
        ])->values();
    }

    protected function messageRow(Message $message): array
    {
        return [
            'id' => $message->id,
            'subject' => $message->subject,
            'body' => $this->plainText($message->body),
            'from' => $message->creator?->name,
            'sent_on' => $message->created_at?->toDateString(),
        ];
    }

    private function plainText(?string $html): string
    {
        $text = preg_replace('/<br\s*\/?>|<\/(p|div|li|h[1-6])>/i', "\n", (string) $html);
        $text = html_entity_decode(strip_tags($text), ENT_QUOTES | ENT_HTML5, 'UTF-8');

        return trim(preg_replace("/\n{3,}/", "\n\n", $text));
    }
}
