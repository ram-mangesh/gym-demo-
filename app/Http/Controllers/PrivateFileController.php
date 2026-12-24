<?php

namespace App\Http\Controllers;

use App\Models\Document;
use App\Models\ProgressPhoto;
use App\Models\User;
use Illuminate\Support\Facades\Storage;

/** Documents and progress photos: for their owner, and for staff who may see that person. */
class PrivateFileController extends Controller
{
    /** Shown in the browser. Anything else is downloaded, so an uploaded web page cannot run here. */
    private const INLINE = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf'];

    public function show(string $path)
    {
        $file = Document::where('file_path', $path)->first() ?? ProgressPhoto::where('file_path', $path)->first();
        $disk = Storage::disk('private');

        // The same answer for "not there" and "not yours", so paths cannot be guessed.
        abort_unless($file && $this->maySee(auth()->user(), $file->user_id) && $disk->exists($path), 404);

        $type = $disk->mimeType($path);
        $headers = ['X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, no-store'];

        return in_array($type, self::INLINE, true)
            ? $disk->response($path, $file->file_name, $headers)
            : $disk->download($path, $file->file_name, $headers);
    }

    private function maySee(User $viewer, int $ownerId): bool
    {
        if ($viewer->id === $ownerId) {
            return true;
        }

        $owner = User::withoutGlobalScopes()->find($ownerId);
        if (!$owner || (!$viewer->isSuperAdmin() && $owner->gym_id !== $viewer->gym_id)) {
            return false;
        }

        return $viewer->isSuperAdmin()
            || $viewer->getCachedPermissions()->contains($owner->isMember() ? 'view_members' : 'view_staff');
    }
}
