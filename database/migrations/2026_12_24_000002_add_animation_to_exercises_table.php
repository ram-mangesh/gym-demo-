<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('exercises', function (Blueprint $table) {
            // One of the drawings in public/exercise-art.
            $table->string('art', 100)->nullable();
            // The gym's own picture or GIF, on the private disk. Shown instead of the drawing.
            $table->string('media_path')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('exercises', function (Blueprint $table) {
            $table->dropColumn(['art', 'media_path']);
        });
    }
};
