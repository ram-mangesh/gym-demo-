<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Spatie\Permission\PermissionRegistrar;

return new class extends Migration
{
    private const PERMISSIONS = [
        'view_exercises' => 'View Exercises',
        'add_exercise' => 'Add Exercise',
        'edit_exercise' => 'Edit Exercise',
        'delete_exercise' => 'Delete Exercise',
    ];

    public function up(): void
    {
        Schema::create('exercises', function (Blueprint $table) {
            $table->id();
            $table->foreignId('gym_id')->nullable()->constrained('gyms')->onDelete('cascade');
            $table->string('name');
            $table->string('muscle', 30);
            $table->json('secondary_muscles')->nullable();
            $table->string('equipment', 30);
            $table->string('difficulty', 30);
            $table->json('steps')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['gym_id', 'name']);
        });

        // A new installation gets these rows from the seeders instead.
        if (DB::table('modules')->doesntExist()) {
            return;
        }

        $now = now();
        $module = DB::table('modules')->insertGetId([
            'name' => 'exercises', 'status' => 'active', 'is_additional' => false,
            'created_at' => $now, 'updated_at' => $now,
        ]);
        foreach (DB::table('packages')->pluck('id') as $package) {
            DB::table('package_modules')->insert([
                'package_id' => $package, 'module_id' => $module, 'created_at' => $now, 'updated_at' => $now,
            ]);
        }

        foreach (self::PERMISSIONS as $name => $label) {
            $permission = DB::table('permissions')->insertGetId([
                'name' => $name, 'display_name' => $label, 'guard_name' => 'web',
                'created_at' => $now, 'updated_at' => $now,
            ]);
            $roles = DB::table('roles')->where('name', 'like', 'admin-%')
                ->when($name === 'view_exercises', fn ($q) => $q->orWhere('name', 'like', 'staff-%'))
                ->pluck('id');
            foreach ($roles as $role) {
                DB::table('role_has_permissions')->insert(['permission_id' => $permission, 'role_id' => $role]);
            }
        }

        $this->forgetCaches();
    }

    public function down(): void
    {
        // Pivot rows go with them.
        DB::table('permissions')->whereIn('name', array_keys(self::PERMISSIONS))->delete();
        DB::table('modules')->where('name', 'exercises')->delete();
        Schema::dropIfExists('exercises');

        $this->forgetCaches();
    }

    private function forgetCaches(): void
    {
        app(PermissionRegistrar::class)->forgetCachedPermissions();
        foreach (DB::table('packages')->pluck('id') as $id) {
            Cache::forget("package_modules_$id");
        }
        foreach (DB::table('users')->pluck('id') as $id) {
            Cache::forget("user_permissions_$id");
        }
    }
};
