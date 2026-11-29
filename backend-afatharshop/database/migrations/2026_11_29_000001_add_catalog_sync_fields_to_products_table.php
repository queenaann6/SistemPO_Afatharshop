<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            if (!Schema::hasColumn('products', 'open_date')) {
                $table->date('open_date')->nullable()->after('tutup_po');
            }
            if (!Schema::hasColumn('products', 'estimated_shipment_text')) {
                $table->string('estimated_shipment_text', 200)->nullable()->after('estimated_shipment');
            }
            if (!Schema::hasColumn('products', 'sale_quota')) {
                $table->string('sale_quota', 100)->nullable()->after('original_price');
            }
            if (!Schema::hasColumn('products', 'options_data')) {
                $table->json('options_data')->nullable()->after('thumbnails');
            }
        });
    }

    public function down(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $cols = array_values(array_filter([
                Schema::hasColumn('products', 'open_date') ? 'open_date' : null,
                Schema::hasColumn('products', 'estimated_shipment_text') ? 'estimated_shipment_text' : null,
                Schema::hasColumn('products', 'sale_quota') ? 'sale_quota' : null,
                Schema::hasColumn('products', 'options_data') ? 'options_data' : null,
            ]));
            if (!empty($cols)) {
                $table->dropColumn($cols);
            }
        });
    }
};
