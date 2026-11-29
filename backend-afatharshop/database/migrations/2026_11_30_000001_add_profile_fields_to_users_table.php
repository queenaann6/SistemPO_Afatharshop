<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Tambah kolom biodata profil mitra pada tabel users.
     */
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (!Schema::hasColumn('users', 'gender')) {
                $table->string('gender', 30)->nullable()->after('city');
            }
            if (!Schema::hasColumn('users', 'birth_date')) {
                $table->date('birth_date')->nullable()->after('gender');
            }
            if (!Schema::hasColumn('users', 'account_type')) {
                $table->string('account_type', 30)->nullable()->after('birth_date');
            }
            if (!Schema::hasColumn('users', 'language')) {
                $table->string('language', 20)->nullable()->after('account_type');
            }
        });
    }

    /**
     * Rollback kolom biodata profil mitra.
     */
    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            foreach (['gender', 'birth_date', 'account_type', 'language'] as $col) {
                if (Schema::hasColumn('users', 'gender') && $col === 'gender') {
                    $table->dropColumn('gender');
                }
                if (Schema::hasColumn('users', 'birth_date') && $col === 'birth_date') {
                    $table->dropColumn('birth_date');
                }
                if (Schema::hasColumn('users', 'account_type') && $col === 'account_type') {
                    $table->dropColumn('account_type');
                }
                if (Schema::hasColumn('users', 'language') && $col === 'language') {
                    $table->dropColumn('language');
                }
            }
        });
    }
};
