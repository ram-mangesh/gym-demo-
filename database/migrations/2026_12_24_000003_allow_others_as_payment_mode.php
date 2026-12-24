<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** The payment form saves "others", which MySQL rejected because only "other" was listed. */
return new class extends Migration
{
    private const MODES = ['cash', 'bank_transfer', 'cheque', 'credit_card', 'debit_card', 'mobile_money', 'other'];

    public function up(): void
    {
        $this->allow([...self::MODES, 'others']);
    }

    public function down(): void
    {
        DB::table('payments')->where('payment_mode', 'others')->update(['payment_mode' => 'other']);
        $this->allow(self::MODES);
    }

    private function allow(array $modes): void
    {
        Schema::table('payments', fn (Blueprint $table) => $table->enum('payment_mode', $modes)->default('cash')->change());
    }
};
