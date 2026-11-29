<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

class ProductVariant extends Model
{
    protected $table = 'product_variants';

    protected $fillable = [
        'product_id',
        'model',
        'size',
        'color',
        'sku',
        'stock',
        'price',
        'addon',
        'hpp',
        'is_active',
    ];

    protected $casts = [
        'is_active' => 'boolean',
        'stock'     => 'integer',
        'price'     => 'float',
        'addon'     => 'float',
        'hpp'       => 'float',
    ];

    public function product()
    {
        return $this->belongsTo(Product::class, 'product_id');
    }

    /**
     * Hitung total qty terpakai per product_variant_id dari pesanan aktif (non-batal/tolak).
     *
     * @param  array<int, int|string>  $variantIds
     * @return array<int, int>
     */
    public static function usedQuantitiesByVariantIds(array $variantIds): array
    {
        $ids = array_values(array_filter(array_map('intval', $variantIds), fn ($id) => $id > 0));
        if (empty($ids)) {
            return [];
        }

        return DB::table('order_items')
            ->join('orders', 'order_items.order_id', '=', 'orders.id')
            ->whereIn('order_items.product_variant_id', $ids)
            ->whereNull('orders.deleted_at')
            ->whereNotIn('orders.status', ['batal', 'Dibatalkan', 'Ditolak'])
            ->whereRaw("UPPER(COALESCE(orders.marketing_status, '')) != 'TOLAK'")
            ->groupBy('order_items.product_variant_id')
            ->select('order_items.product_variant_id', DB::raw('SUM(order_items.quantity) as total_used'))
            ->pluck('total_used', 'product_variant_id')
            ->map(fn ($qty) => (int) $qty)
            ->toArray();
    }

    /**
     * Hitung total qty terpakai untuk seluruh varian milik daftar product_id.
     *
     * @param  array<int, int|string>  $productIds
     * @return array<int, int>
     */
    public static function usedQuantitiesByProductIds(array $productIds): array
    {
        $ids = array_values(array_filter(array_map('intval', $productIds), fn ($id) => $id > 0));
        if (empty($ids)) {
            return [];
        }

        return DB::table('order_items')
            ->join('orders', 'order_items.order_id', '=', 'orders.id')
            ->join('product_variants', 'order_items.product_variant_id', '=', 'product_variants.id')
            ->whereIn('product_variants.product_id', $ids)
            ->whereNull('orders.deleted_at')
            ->whereNotIn('orders.status', ['batal', 'Dibatalkan', 'Ditolak'])
            ->whereRaw("UPPER(COALESCE(orders.marketing_status, '')) != 'TOLAK'")
            ->groupBy('order_items.product_variant_id')
            ->select('order_items.product_variant_id', DB::raw('SUM(order_items.quantity) as total_used'))
            ->pluck('total_used', 'product_variant_id')
            ->map(fn ($qty) => (int) $qty)
            ->toArray();
    }
}
