<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Address;
use App\Models\Cart;
use App\Models\CartItem;
use App\Models\Installment;
use App\Models\Invoice;
use App\Models\Notification;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\OrderStatusHistory;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use App\Support\OrderSerializer;
use App\Support\TerminPlan;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class OrderController extends Controller
{
    /**
     * Daftar pesanan PO milik user yang sedang login.
     */
    public function index(Request $request)
    {
        $user = $request->user('api');

        $orders = Order::active()
            ->with(['items.variant.product.brand', 'items.variant.product.batch', 'items.address', 'invoice.installments', 'invoice.payments', 'address', 'user'])
            ->where('user_id', $user->id)
            ->orderByDesc('id')
            ->get()
            ->map(fn (Order $order) => OrderSerializer::payload($order))
            ->values();

        return response()->json([
            'success' => true,
            'message' => 'Daftar Pesanan PO milik ' . ($user->nama ?? $user->name),
            'total'   => $orders->count(),
            'data'    => $orders,
        ], 200);
    }

    /**
     * Detail satu pesanan PO (hanya milik user login atau admin).
     */
    public function show(Request $request, string $id)
    {
        $user = $request->user('api') ?? auth('api')->user();
        if (!$user) {
            return response()->json(['success' => false, 'message' => 'Unauthenticated.'], 401);
        }

        $isAdmin = in_array($user->role ?? '', ['owner', 'finance', 'marketing'], true);

        $query = Order::active()
            ->with(['items.variant.product.brand', 'items.variant.product.batch', 'items.address', 'invoice.installments', 'invoice.payments', 'address', 'user'])
            ->where(function ($q) use ($id) {
                $q->where('id', $id)->orWhere('order_number', $id);
            });

        if (!$isAdmin) {
            $query->where('user_id', $user->id);
        }

        $order = $query->first();

        if (!$order) {
            return response()->json([
                'success' => false,
                'message' => 'Pesanan tidak ditemukan.',
            ], 404);
        }

        return response()->json([
            'success' => true,
            'data'    => OrderSerializer::payload($order),
        ], 200);
    }

    /**
     * Detail invoice dari satu pesanan PO (milik user login atau admin).
     */
    public function invoice(Request $request, string $id)
    {
        $user = $request->user('api') ?? auth('api')->user();
        if (!$user) {
            return response()->json(['success' => false, 'message' => 'Unauthenticated.'], 401);
        }

        $isAdmin = in_array($user->role ?? '', ['owner', 'finance', 'marketing'], true);

        $order = Order::active()
            ->with([
                'items.variant.product.brand',
                'items.variant.product.batch',
                'items.address',
                'invoice.installments',
                'invoice.payments',
                'address',
                'user'
            ])
            ->where(function ($q) use ($id) {
                $q->where('id', $id)
                  ->orWhere('order_number', $id)
                  ->orWhereHas('invoice', fn ($iq) => $iq->where('id', $id)->orWhere('invoice_number', $id));
            });

        if (!$isAdmin) {
            $order->where('user_id', $user->id);
        }

        $result = $order->first();

        if (!$result) {
            return response()->json([
                'success' => false,
                'message' => 'Invoice atau pesanan tidak ditemukan.',
            ], 404);
        }

        return response()->json([
            'success' => true,
            'message' => 'Detail invoice berhasil dimuat.',
            'data'    => OrderSerializer::payload($result),
        ], 200);
    }

    /**
     * Pembatalan pesanan PO oleh pelanggan (mitra).
     */
    public function cancelOrder(Request $request, string $id)
    {
        $user = $request->user('api') ?? auth('api')->user();
        if (!$user) {
            return response()->json(['success' => false, 'message' => 'Unauthenticated.'], 401);
        }

        $isAdmin = in_array($user->role ?? '', ['owner', 'finance', 'marketing'], true);

        $query = Order::active()
            ->with(['invoice.installments', 'invoice.payments'])
            ->where(function ($q) use ($id) {
                $q->where('id', $id)->orWhere('order_number', $id);
            });

        if (!$isAdmin) {
            $query->where('user_id', $user->id);
        }

        $order = $query->first();

        if (!$order) {
            return response()->json([
                'success' => false,
                'message' => 'Pesanan tidak ditemukan.',
            ], 404);
        }

        $currentStatus = strtolower(trim((string) $order->status));
        $cancellableStatuses = [
            'open',
            'menunggu acc marketing',
            'draft',
            'menunggu dp',
            'menunggu pembayaran dp',
        ];

        // Cegah pembatalan mandiri jika sudah ada bukti pembayaran yang diverifikasi/disetujui
        $hasApprovedPayment = $order->payments()->where('payments.status', 'disetujui')->exists();
        if ($hasApprovedPayment && !$isAdmin) {
            return response()->json([
                'success' => false,
                'message' => 'Pesanan dengan pembayaran yang sudah disetujui tidak dapat dibatalkan secara mandiri. Silakan hubungi CS/Admin.',
            ], 422);
        }

        if (!in_array($currentStatus, $cancellableStatuses, true) && !$isAdmin) {
            return response()->json([
                'success' => false,
                'message' => "Pesanan dengan status '{$order->status}' tidak dapat dibatalkan.",
            ], 422);
        }

        $cancelReason = trim((string) ($request->input('reason') ?? $request->input('cancel_reason') ?? 'Dibatalkan oleh pelanggan'));

        DB::transaction(function () use ($order, $user, $cancelReason) {
            $order->status = 'Dibatalkan';
            $order->marketing_status = 'REJECTED';
            $order->save();

            if ($order->invoice) {
                $order->invoice->status = 'batal';
                $order->invoice->save();
            }

            OrderStatusHistory::create([
                'order_id'   => $order->id,
                'status'     => 'Dibatalkan',
                'note'       => $cancelReason,
                'changed_by' => $user->id,
                'created_at' => now(),
            ]);
        });

        $fresh = $order->fresh(['items.variant.product.brand', 'items.variant.product.batch', 'items.address', 'invoice.installments', 'invoice.payments', 'address', 'user']);

        return response()->json([
            'success' => true,
            'message' => "Pesanan {$order->order_number} berhasil dibatalkan.",
            'data'    => OrderSerializer::payload($fresh),
        ], 200);
    }

    /**
     * Membuat pesanan PO baru beserta invoice dan 3 tahap pembayaran.
     */
    public function store(Request $request)
    {
        $rawItems = $request->input('items', []);
        if (is_array($rawItems)) {
            $rawItems = array_map(function ($item) {
                // Pastikan product_variant_id valid jika ada
                if (!empty($item['product_variant_id'])) {
                    $exists = ProductVariant::where('id', $item['product_variant_id'])->exists();
                    if (!$exists) {
                        $item['product_variant_id'] = null;
                    }
                }

                // Resolusi varian dari product_id jika variant_id kosong atau invalid
                if (empty($item['product_variant_id']) && !empty($item['product_id'])) {
                    $hasVariants = ProductVariant::where('product_id', $item['product_id'])->exists();
                    if ($hasVariants) {
                        $vQuery = ProductVariant::where('product_id', $item['product_id'])
                            ->where('is_active', true);
                        if (!empty($item['model'])) {
                            $vQuery->whereRaw('LOWER(TRIM(model)) = ?', [mb_strtolower(trim((string) $item['model']))]);
                        }
                        if (!empty($item['size'])) {
                            $vQuery->whereRaw('LOWER(TRIM(size)) = ?', [mb_strtolower(trim((string) $item['size']))]);
                        }
                        if (!empty($item['color'])) {
                            $vQuery->whereRaw('LOWER(TRIM(color)) = ?', [mb_strtolower(trim((string) $item['color']))]);
                        }
                        $item['product_variant_id'] = $vQuery->orderBy('id')->value('id');
                        if (empty($item['product_variant_id']) && empty($item['model']) && empty($item['size']) && empty($item['color'])) {
                            $item['product_variant_id'] = ProductVariant::where('product_id', $item['product_id'])
                                ->where('is_active', true)
                                ->orderBy('id')
                                ->value('id');
                        }
                    } else {
                        // Jika produk di database belum punya varian tersimpan, buat varian default otomatis
                        $prod = Product::find($item['product_id']);
                        if ($prod) {
                            $v = ProductVariant::create([
                                'product_id' => $prod->id,
                                'model'      => $item['model'] ?? 'Standar',
                                'size'       => $item['size'] ?? 'ALL',
                                'color'      => $item['color'] ?? 'Default',
                                'sku'        => 'SKU-' . strtoupper(Str::random(6)),
                                'stock'      => 100,
                                'price'      => $prod->price,
                                'is_active'  => true,
                            ]);
                            $item['product_variant_id'] = $v->id;
                        }
                    }
                }

                // Fallback varian aktif hanya jika tidak ada product_id dan product_variant_id sama sekali
                if (empty($item['product_variant_id']) && empty($item['product_id'])) {
                    $item['product_variant_id'] = ProductVariant::whereHas('product', fn ($q) => $q->where('is_active', true))->value('id');
                }
                return $item;
            }, $rawItems);
            $request->merge(['items' => $rawItems]);
        }

        $validator = Validator::make($request->all(), [
            'total_amount'     => 'required|numeric|min:1000',
            'subtotal'         => 'nullable|numeric|min:0',
            'shipping_cost'    => 'nullable|numeric|min:0',
            'address_id'       => 'nullable|integer',
            'courier_name'     => 'nullable|string|max:100',
            'notes'            => 'nullable|string',
            'is_split_address' => 'nullable|boolean',
            'items'            => 'required|array|min:1',
            'items.*.product_variant_id' => 'required|integer',
            'items.*.quantity'           => 'required|integer|min:1',
            'items.*.unit_price'         => 'required|numeric|min:0',
            'items.*.fee'                => 'nullable|numeric',
            'items.*.discount_nominal'   => 'nullable|numeric',
            'items.*.brand_discount_nominal' => 'nullable|numeric|min:0',
            'items.*.addon_nominal'      => 'nullable|numeric',
            'items.*.subtotal'           => 'nullable|numeric|min:0',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validasi pemesanan gagal.',
                'errors'  => $validator->errors(),
            ], 422);
        }

        $user = $request->user('api');

        if ($user && isset($user->is_active) && !$user->is_active) {
            return response()->json([
                'success' => false,
                'code'    => 'ACCOUNT_INACTIVE',
                'message' => 'Akun Anda sedang dinonaktifkan dan tidak dapat melakukan transaksi baru.',
            ], 403);
        }

        if ($user && !in_array(strtolower(trim($user->level ?? $user->role ?? '')), User::MITRA_LEVELS, true)) {
            return response()->json([
                'success' => false,
                'message' => 'Akun Admin/Staff internal tidak dapat melakukan checkout di etalase toko. Silakan gunakan menu Input Pesanan Manual di Dashboard Purchasing.',
            ], 403);
        }

        if ($request->filled('address_id')) {
            $address = Address::where('user_id', $user->id)->find($request->address_id);
            if (!$address) {
                return response()->json([
                    'success' => false,
                    'message' => 'Alamat pesanan bukan milik akun ini. Pilih alamat dari buku alamat kamu.',
                ], 422);
            }
        }

        $variants = ProductVariant::with('product.brand')
            ->whereIn('id', collect($request->items)->pluck('product_variant_id'))
            ->get()
            ->keyBy('id');

        foreach ($request->items as $index => $item) {
            $variant = $variants->get($item['product_variant_id']);
            if (!$variant || !$variant->product || !$variant->product->is_active) {
                return response()->json([
                    'success' => false,
                    'message' => 'Varian produk pada item ke-' . ($index + 1) . ' tidak ditemukan atau sudah tidak aktif.',
                ], 422);
            }
            if ($variant->product->isClosedPo()) {
                return response()->json([
                    'success' => false,
                    'message' => "PO untuk produk {$variant->product->name} sudah ditutup dan tidak dapat dipesan.",
                ], 422);
            }
        }

        $totalAmount  = (float) $request->total_amount;
        $subtotal     = (float) ($request->subtotal ?? $totalAmount);
        $shippingCost = (float) ($request->shipping_cost ?? 0);

        $computedSubtotal = 0.0;
        $resolvedLines = [];
        $hasAnySplit = (bool) $request->input('is_split_address', false);
        foreach ($request->items as $item) {
            $amounts = OrderSerializer::resolveLineAmounts($item);
            $variant = $variants->get($item['product_variant_id'] ?? null);
            if (empty($amounts['brand_discount_nominal']) && $variant?->product?->brand) {
                $brand = $variant->product->brand;
                $basePrice = (float) ($amounts['unit_price'] ?: $variant->price);
                $value = (float) $brand->discount_value;
                $perUnit = ($brand->discount_type ?? 'pct') === 'nominal'
                    ? $value
                    : ($basePrice * $value) / 100;
                $amounts['brand_discount_nominal'] = max(0, round(min($basePrice, $perUnit) * $amounts['quantity'], 2));
            }
            $computedSubtotal += $amounts['subtotal'];
            $splits = $item['splits'] ?? null;
            $splitsJson = (is_array($splits) && count($splits) > 0) ? json_encode($splits) : null;
            if ($splitsJson !== null) {
                $hasAnySplit = true;
            }
            $itemAddressId = $item['address_id'] ?? $item['addressId'] ?? null;
            if (!$itemAddressId && is_array($splits) && !empty($splits[0]['address']['id'])) {
                $itemAddressId = (int) $splits[0]['address']['id'];
            }
            $resolvedLines[] = array_merge($amounts, [
                'product_variant_id' => $item['product_variant_id'],
                'address_id'         => $itemAddressId ? (int) $itemAddressId : null,
                'splits_data'        => $splitsJson,
            ]);
        }

        if ($computedSubtotal > 0 && abs($computedSubtotal - $subtotal) > 1) {
            $subtotal = round($computedSubtotal, 2);
        }

        if (abs(($subtotal + $shippingCost) - $totalAmount) > 1) {
            $totalAmount = round($subtotal + $shippingCost, 2);
        }

        $status = $request->input('status', 'Menunggu ACC Marketing');
        $marketingStatus = strtoupper(trim((string) $request->input('marketing_status', 'PENDING')));

        $createdOrder = DB::transaction(function () use ($request, $user, $status, $marketingStatus, $totalAmount, $subtotal, $shippingCost, $variants, $resolvedLines, $hasAnySplit) {
            $order = Order::create([
                'user_id'          => $user->id,
                'address_id'       => $request->address_id,
                'order_number'     => 'PO-' . date('Ymd') . '-' . strtoupper(Str::random(5)),
                'status'           => $status,
                'marketing_status' => $marketingStatus,
                'production_status'=> 'Antrian',
                'courier_name'     => $request->courier_name ?: ($request->input('atur_sebelum_kirim', true) ? 'Ditentukan Sebelum Pengiriman' : null),
                'notes'            => $request->notes,
                'is_split_address' => $hasAnySplit,
                'subtotal'         => $subtotal,
                'shipping_cost'    => $shippingCost,
                'total_amount'     => $totalAmount,
                'ordered_at'       => now(),
            ]);

            OrderStatusHistory::create([
                'order_id'   => $order->id,
                'status'     => 'Open',
                'note'       => 'Pesanan dibuat mitra (' . $status . ')',
                'changed_by' => $user->id,
                'created_at' => now(),
            ]);

            foreach ($resolvedLines as $line) {
                OrderItem::create([
                    'order_id'           => $order->id,
                    'address_id'         => $line['address_id'],
                    'product_variant_id' => $line['product_variant_id'],
                    'quantity'           => $line['quantity'],
                    'unit_price'         => $line['unit_price'],
                    'fee'                => $line['fee'],
                    'discount_nominal'   => $line['discount_nominal'],
                    'brand_discount_nominal' => $line['brand_discount_nominal'],
                    'addon_nominal'      => $line['addon_nominal'],
                    'subtotal'           => $line['subtotal'],
                    'splits_data'        => $line['splits_data'],
                    'created_at'         => now(),
                ]);
            }

            $invoice = Invoice::create([
                'order_id'           => $order->id,
                'invoice_number'     => 'INV/' . date('Y/m') . '/' . str_pad((string) $order->id, 5, '0', STR_PAD_LEFT),
                'total_amount'       => $totalAmount,
                'paid_amount'        => 0,
                'outstanding_amount' => $totalAmount,
                'status'             => 'belum_lunas',
                'due_at'             => now()->addDays(3),
            ]);

            $product = $variants->first()?->product;

            $plan = TerminPlan::split($subtotal, TerminPlan::forProduct($product, null, now()));

            foreach ($plan as $stage) {
                Installment::create([
                    'invoice_id'      => $invoice->id,
                    'type'            => $stage['type'],
                    'sequence_number' => $stage['sequence'],
                    'amount'          => $stage['amount'],
                    'paid_amount'     => 0,
                    'status'          => 'belum_bayar',
                    'due_at'          => $stage['due_at'],
                ]);
            }

            // Hapus item yang dipesan dari keranjang belanja user di database
            $cart = Cart::where('user_id', $user->id)->first();
            if ($cart) {
                $orderedVariantIds = collect($request->items)->pluck('product_variant_id')->filter()->all();
                if (!empty($orderedVariantIds)) {
                    CartItem::where('cart_id', $cart->id)
                        ->whereIn('product_variant_id', $orderedVariantIds)
                        ->delete();
                }
            }

            return $order->load(['items.variant.product.brand', 'items.variant.product.batch', 'items.address', 'invoice.installments', 'invoice.payments', 'address', 'user']);
        });

        return response()->json([
            'success' => true,
            'message' => 'Pesanan PO berhasil disimpan.',
            'data'    => OrderSerializer::payload($createdOrder),
        ], 201);
    }

    /**
     * Memperbarui alamat pengiriman dan jasa kirim pesanan oleh mitra setelah barang Ready.
     */
    public function updateAddress(Request $request, string $id)
    {
        $user = $request->user('api');
        $order = Order::active()
            ->where('user_id', $user->id)
            ->where(function ($q) use ($id) {
                $q->where('id', $id)->orWhere('order_number', $id);
            })
            ->first();

        if (!$order) {
            return response()->json([
                'success' => false,
                'message' => 'Pesanan tidak ditemukan.',
            ], 404);
        }

        // Alamat dropship terkunci setelah mitra mengonfirmasi dan selama
        // menunggu Admin Finance menginput ongkir. Status 'Menunggu Input Ongkir'
        // menandakan konfirmasi sudah dikirim; perubahan susulan ditolak agar
        // data alamat & alokasi barang tidak bergerak selama penimbangan.
        $currentStatus = strtolower(trim((string) $order->status));
        $addressLocked = $currentStatus === 'menunggu input ongkir'
            || $currentStatus === 'pengisian alamat'
            || (float) $order->shipping_cost > 0
            || str_contains($currentStatus, 'pelunasan')
            || str_contains($currentStatus, 'siap kirim')
            || str_contains($currentStatus, 'dikirim')
            || str_contains($currentStatus, 'selesai');

        if ($addressLocked) {
            return response()->json([
                'success' => false,
                'message' => 'Alamat pengiriman sudah terkunci. Menunggu Admin menginput ongkos kirim sebelum pesanan dapat diubah kembali.',
            ], 423);
        }

        $validator = Validator::make($request->all(), [
            'address_id'       => 'nullable',
            'courier_name'     => 'nullable|string|max:100',
            'notes'            => 'nullable|string',
            'is_split_address' => 'nullable|boolean',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validasi alamat gagal.',
                'errors'  => $validator->errors(),
            ], 422);
        }

        if ($request->filled('address_id')) {
            $addrId = $request->input('address_id');
            if (is_numeric($addrId)) {
                $exists = Address::where('id', (int) $addrId)->where('user_id', $user->id)->exists();
                if ($exists) {
                    $order->address_id = (int) $addrId;
                }
            }
        }
        if ($request->has('courier_name')) {
            $order->courier_name = $request->courier_name;
        }
        if ($request->has('notes')) {
            $order->notes = $request->notes;
        }
        if ($request->has('is_split_address')) {
            $hasItemSplits = $order->items()->whereNotNull('splits_data')->exists();
            $order->is_split_address = (bool) $request->is_split_address && $hasItemSplits;
        }

        $order->status = 'Menunggu Input Ongkir';
        $order->save();

        OrderStatusHistory::create([
            'order_id'   => $order->id,
            'status'     => 'Pengisian Alamat',
            'note'       => 'Alamat pengiriman dikonfirmasi mitra. Menunggu input ongkir Admin.',
            'changed_by' => $user->id,
            'created_at' => now(),
        ]);

        $this->notifyAdminsOrderEdited($order, $user, 'alamat pengiriman dikonfirmasi & menunggu input ongkir');

        return response()->json([
            'success' => true,
            'message' => 'Alamat pengiriman berhasil dikonfirmasi. Menunggu input ongkir Admin.',
            'data'    => OrderSerializer::payload($order->fresh(['items.variant.product.brand', 'items.variant.product.batch', 'items.address', 'invoice.installments', 'invoice.payments', 'address', 'user'])),
        ], 200);
    }

    /**
     * Memperbarui pesanan PO (tambah/ubah/hapus item, split alamat, kurir, catatan) oleh mitra atau admin.
     */
    public function update(Request $request, string $id)
    {
        $user = $request->user('api') ?? auth('api')->user();
        if (!$user) {
            return response()->json(['success' => false, 'message' => 'Unauthenticated.'], 401);
        }

        $rawOrderId = trim((string) $id);
        $order = Order::active()
            ->with(['items.variant.product', 'invoice.installments', 'invoice.payments'])
            ->where(function ($q) use ($rawOrderId) {
                if (is_numeric($rawOrderId)) {
                    $q->where('id', (int) $rawOrderId);
                }
                $q->orWhere('order_number', $rawOrderId);
            })
            ->first();

        if (!$order) {
            return response()->json([
                'success' => false,
                'message' => 'Pesanan tidak ditemukan.',
            ], 404);
        }

        $isAdmin = in_array($user->role ?? '', ['owner', 'finance', 'marketing'], true);
        if (!$isAdmin && (int) $order->user_id !== (int) $user->id) {
            return response()->json([
                'success' => false,
                'message' => 'Anda tidak memiliki hak untuk mengubah pesanan ini.',
            ], 403);
        }

        $currentStatus = strtolower(trim((string) $order->status));
        if (in_array($currentStatus, ['selesai', 'batal', 'dikirim', 'terkirim'], true)) {
            return response()->json([
                'success' => false,
                'message' => 'Pesanan yang sudah ' . $order->status . ' tidak dapat diubah kembali.',
            ], 422);
        }

        // 1. Alamat dasar & kurir & catatan
        if ($request->has('address_id')) {
            $addrId = $request->input('address_id');
            if ($addrId && is_numeric($addrId)) {
                $exists = Address::where('id', (int) $addrId)->exists();
                $order->address_id = $exists ? (int) $addrId : null;
            } else {
                $order->address_id = null;
            }
        }
        if ($request->filled('courier_name')) {
            $order->courier_name = trim((string) $request->courier_name);
        } elseif ($request->filled('ekspedisi')) {
            $order->courier_name = trim((string) $request->ekspedisi);
        }
        if ($request->has('notes')) {
            $order->notes = $request->notes;
        }
        if ($request->has('is_split_address')) {
            $order->is_split_address = (bool) $request->is_split_address;
        }
        // Hanya admin/tim operasional yang berhak mengubah ongkos kirim secara manual
        if ($isAdmin && $request->has('shipping_cost')) {
            $order->shipping_cost = max(0, (float) $request->shipping_cost);
        }

        // 2. Pembaruan item & split alokasi
        $rawItems = $request->input('items');
        $oldItems = $order->items->loadMissing('variant.product');
        $oldCount = $oldItems->count();
        $oldQty = (int) $oldItems->sum('quantity');
        $itemActionSummary = null;
        $notificationTitle = 'Pesanan mitra diperbarui';

        if (is_array($rawItems)) {
            if (count($rawItems) === 0) {
                return response()->json([
                    'success' => false,
                    'message' => 'Pesanan minimal harus memiliki 1 item produk.',
                ], 422);
            }

            $variantIds = [];
            foreach ($rawItems as $it) {
                $vId = $it['product_variant_id'] ?? $it['variantId'] ?? $it['variant_id'] ?? null;
                if (is_string($vId) && preg_match('/^[a-z]+-(\d+)$/i', trim($vId), $vm)) {
                    $vId = (int) $vm[1];
                }
                if ($vId && is_numeric($vId)) {
                    $variantIds[] = (int) $vId;
                }
            }
            $existingVariants = ProductVariant::with('product.brand')
                ->whereIn('id', $variantIds)
                ->get()
                ->keyBy('id');

            $fallbackProduct = $oldItems->first()?->variant?->product;

            $newItemsData = [];
            $resolvedLabels = [];
            $computedSubtotal = 0.0;
            $hasAnySplit = false;

            foreach ($rawItems as $item) {
                $vId = $item['product_variant_id'] ?? $item['variantId'] ?? $item['variant_id'] ?? null;
                if (is_string($vId) && preg_match('/^[a-z]+-(\d+)$/i', trim($vId), $vm)) {
                    $vId = (int) $vm[1];
                }
                $variant = ($vId && is_numeric($vId)) ? $existingVariants->get((int) $vId) : null;

                $rawPid = $item['product_id'] ?? $item['productId'] ?? null;
                if (is_string($rawPid) && preg_match('/^[a-z]+-(\d+)$/i', trim($rawPid), $pm)) {
                    $rawPid = (int) $pm[1];
                }
                $pId = (is_numeric($rawPid) && (int) $rawPid > 0) ? (int) $rawPid : $fallbackProduct?->id;

                if (!$variant && $pId) {
                    $model = trim((string) ($item['variation'] ?? $item['model'] ?? ''));
                    $size = trim((string) ($item['size'] ?? ''));
                    $color = trim((string) ($item['color'] ?? ''));
                    $variant = ProductVariant::with('product.brand')
                        ->where('product_id', $pId)
                        ->when($model !== '', fn ($q) => $q->whereRaw('LOWER(TRIM(model)) = ?', [mb_strtolower($model)]))
                        ->when($size !== '', fn ($q) => $q->whereRaw('LOWER(TRIM(size)) = ?', [mb_strtolower($size)]))
                        ->when($color !== '', fn ($q) => $q->whereRaw('LOWER(TRIM(color)) = ?', [mb_strtolower($color)]))
                        ->first();

                    if (!$variant) {
                        $variant = ProductVariant::with('product.brand')
                            ->where('product_id', $pId)
                            ->orderBy('id')
                            ->first();
                    }

                    if (!$variant) {
                        $targetProd = Product::with('brand')->find($pId);
                        if ($targetProd) {
                            $variant = ProductVariant::create([
                                'product_id' => $targetProd->id,
                                'model'      => $model !== '' ? $model : 'Standard',
                                'size'       => $size !== '' ? $size : 'ALL',
                                'color'      => $color !== '' ? $color : 'Standard',
                                'sku'        => 'PO-' . $targetProd->id . '-' . uniqid(),
                                'stock'      => 999,
                                'price'      => (float) ($item['unit_price'] ?? $item['price'] ?? 0),
                                'is_active'  => true,
                            ]);
                            $variant->setRelation('product', $targetProd);
                        }
                    }
                }

                $qty = max(1, (int) ($item['quantity'] ?? $item['qty'] ?? 1));
                $variantPrice = ($variant && (float) $variant->price > 0) ? (float) $variant->price : null;
                $unitPrice = $isAdmin
                    ? (float) ($item['unit_price'] ?? $item['price'] ?? $variantPrice ?? 0)
                    : (float) ($variantPrice ?? $item['unit_price'] ?? $item['price'] ?? 0);
                $fee = (float) ($item['fee'] ?? $item['feeNominal'] ?? 0);
                $discountNominal = (float) ($item['discount_nominal'] ?? $item['discountNominal'] ?? 0);
                $brandDiscountNominal = max(0, (float) ($item['brand_discount_nominal'] ?? $item['brandDiscountNominal'] ?? 0));
                if ($brandDiscountNominal <= 0 && $variant) {
                    $existingItem = $order->items->firstWhere('product_variant_id', $variant->id);
                    if ($existingItem && (int) $existingItem->quantity > 0 && (float) $existingItem->brand_discount_nominal > 0) {
                        $perUnitBrandDisc = (float) $existingItem->brand_discount_nominal / (int) $existingItem->quantity;
                        $brandDiscountNominal = round($perUnitBrandDisc * $qty, 2);
                    } elseif ($variant->product?->brand) {
                        $brand = $variant->product->brand;
                        $value = (float) $brand->discount_value;
                        $perUnit = ($brand->discount_type ?? 'pct') === 'nominal'
                            ? $value
                            : ($unitPrice * $value) / 100;
                        $brandDiscountNominal = max(0, round(min($unitPrice, $perUnit) * $qty, 2));
                    }
                }
                $addonNominal = (float) ($item['addon_nominal'] ?? $item['addonNominal'] ?? 0);
                $lineSubtotal = (float) ($item['subtotal'] ?? ($unitPrice * $qty - $discountNominal + $addonNominal));

                $splits = $item['splits'] ?? null;
                $splitsJson = null;
                $itemAddressId = $item['address_id'] ?? $item['addressId'] ?? null;

                if (is_array($splits) && count($splits) > 0) {
                    $encodedSplits = json_encode(array_values($splits));
                    $splitsJson = $encodedSplits !== false ? $encodedSplits : null;
                    $hasAnySplit = true;
                    if (!$itemAddressId && !empty($splits[0]['address']['id'])) {
                        $itemAddressId = $splits[0]['address']['id'];
                    }
                }

                // Pastikan address_id valid di tabel addresses (alamat split lokal/sementara disimpan di splits_data)
                if ($itemAddressId && is_numeric($itemAddressId)) {
                    $itemAddressId = Address::where('id', (int) $itemAddressId)->exists()
                        ? (int) $itemAddressId
                        : null;
                } else {
                    $itemAddressId = null;
                }

                $computedSubtotal += $lineSubtotal;

                $itemProdName = $variant?->product?->name ?? ($item['title'] ?? 'Produk PO');
                $varParts = array_filter([
                    $variant?->model ?? ($item['variation'] ?? $item['model'] ?? null),
                    $variant?->size ?? ($item['size'] ?? null),
                    $variant?->color ?? ($item['color'] ?? null),
                ], fn ($v) => trim((string) $v) !== '');
                $resolvedLabels[] = $itemProdName . (!empty($varParts) ? ' (' . implode(' / ', $varParts) . ')' : '') . " {$qty} pcs";

                $newItemsData[] = [
                    'order_id'           => $order->id,
                    'address_id'         => $itemAddressId,
                    'product_variant_id' => $variant?->id,
                    'quantity'           => $qty,
                    'unit_price'         => $unitPrice,
                    'fee'                => $fee,
                    'discount_nominal'   => $discountNominal,
                    'brand_discount_nominal' => $brandDiscountNominal,
                    'addon_nominal'      => $addonNominal,
                    'subtotal'           => max(0, $lineSubtotal),
                    'splits_data'        => $splitsJson,
                    'created_at'         => now(),
                ];
            }

            $subtotalChanged = abs($computedSubtotal - (float) $order->subtotal) >= 0.01;

            DB::transaction(function () use ($order, $newItemsData, $computedSubtotal, $hasAnySplit, $subtotalChanged, $user) {
                // Hapus item lama dan simpan item baru
                OrderItem::where('order_id', $order->id)->delete();
                foreach ($newItemsData as $d) {
                    OrderItem::create($d);
                }

                $order->subtotal = $computedSubtotal;
                $order->total_amount = $computedSubtotal + (float) $order->shipping_cost;
                if ($hasAnySplit) {
                    $order->is_split_address = true;
                }
                $order->save();

                // Sinkronisasi invoice & installments hanya bila nilai tagihan berubah
                $invoice = $order->invoice;
                if ($invoice && $subtotalChanged) {
                    $invoice->total_amount = $order->total_amount;

                    $firstProduct = $order->items()->first()?->variant?->product;
                    $stages = TerminPlan::forProduct($firstProduct, null, now());
                    $installmentsList = $invoice->installments()->orderBy('sequence_number')->get();
                    $byType = $installmentsList->keyBy('type');
                    $lockedTotal = 0.0;
                    $free = [];
                    foreach ($stages as $stage) {
                        $row = $byType->get($stage['type']) ?? $installmentsList->firstWhere('sequence_number', $stage['sequence']);
                        if ($row && ($row->status === 'lunas' || (float) $row->paid_amount > 0)) {
                            $lockedTotal += (float) $row->amount;
                        } else {
                            $free[] = ['row' => $row, 'stage' => $stage];
                        }
                    }
                    if (!empty($free)) {
                        $remaining = max(0, $computedSubtotal - $lockedTotal);
                        $amounts = TerminPlan::split($remaining, TerminPlan::rescale(array_values(array_column($free, 'stage'))));
                        foreach ($free as $i => $entry) {
                            if ($entry['row']) {
                                $entry['row']->amount = $amounts[$i]['amount'];
                                $entry['row']->save();
                            }
                        }
                    }

                    $installmentPaid = (float) $invoice->installments()->sum('paid_amount');
                    $stagelessPaid = (float) Payment::where('invoice_id', $invoice->id)->whereNull('installment_id')->where('status', 'disetujui')->sum('amount');
                    $invoice->paid_amount = round($installmentPaid + $stagelessPaid, 2);
                    $invoice->outstanding_amount = max(0, round($invoice->total_amount - $invoice->paid_amount, 2));
                    $invoice->status = ($invoice->total_amount > 0 && $invoice->outstanding_amount <= 0) ? 'lunas' : 'belum_lunas';
                    $invoice->save();
                }

                OrderStatusHistory::create([
                    'order_id'   => $order->id,
                    'status'     => $order->status,
                    'note'       => 'Rincian item pesanan diperbarui (' . count($newItemsData) . ' varian)',
                    'changed_by' => $user?->id,
                    'created_at' => now(),
                ]);
            });

            $newCount = count($newItemsData);
            $newQty = (int) array_sum(array_column($newItemsData, 'quantity'));
            if ($newCount > $oldCount) {
                $actionLabel = 'menambah produk';
                $notificationTitle = 'Mitra Tambah Produk Pesanan';
            } elseif ($newCount < $oldCount) {
                $actionLabel = 'menghapus produk';
                $notificationTitle = 'Mitra Hapus Produk Pesanan';
            } elseif ($newQty !== $oldQty) {
                $actionLabel = 'mengubah jumlah produk';
                $notificationTitle = 'Mitra Edit Produk Pesanan';
            } elseif ($hasAnySplit && !$subtotalChanged) {
                $actionLabel = 'mengatur alokasi pengiriman (split alamat)';
            } else {
                $actionLabel = 'mengedit rincian produk';
                $notificationTitle = 'Mitra Edit Produk Pesanan';
            }
            $productDetailText = implode(', ', array_slice($resolvedLabels, 0, 3))
                . (count($resolvedLabels) > 3 ? ' (+' . (count($resolvedLabels) - 3) . ' lainnya)' : '');
            $itemActionSummary = "{$actionLabel}"
                . ($productDetailText !== '' ? ": {$productDetailText}" : '')
                . " ({$newCount} varian, {$newQty} pcs · Total Rp " . number_format((float) $order->total_amount, 0, ',', '.') . ')';
        } else {
            $order->save();
        }

        if (!$isAdmin) {
            $summary = $itemActionSummary ?: 'alamat/kurir/catatan diperbarui';
            $this->notifyAdminsOrderEdited($order, $user, $summary, $notificationTitle);
        }

        $fresh = $order->fresh(['items.variant.product.brand', 'items.variant.product.batch', 'items.address', 'invoice.installments', 'invoice.payments', 'address', 'user']);

        return response()->json([
            'success' => true,
            'message' => "Pesanan {$order->order_number} berhasil diperbarui.",
            'data'    => OrderSerializer::payload($fresh),
        ], 200);
    }

    /**
     * Kirim notifikasi ke seluruh Admin (owner/finance/marketing/purchasing) saat mitra
     * mengubah pesanannya, agar perubahan langsung terlihat di modul
     * pesanan masuk & tagihan admin.
     */
    private function notifyAdminsOrderEdited(Order $order, ?User $actor, string $summary, string $title = 'Pesanan mitra diperbarui'): void
    {
        $actorName = $actor?->nama ?? $order->user?->nama ?? 'Mitra';
        $invoiceNo = $order->invoice?->invoice_number;
        $orderRef = $invoiceNo && $invoiceNo !== $order->order_number
            ? "{$order->order_number} ({$invoiceNo})"
            : $order->order_number;

        $mitraPlaceholders = implode(',', array_fill(0, count(User::MITRA_LEVELS), '?'));
        $adminIds = User::query()
            ->where('is_active', true)
            ->where(function ($q) use ($mitraPlaceholders) {
                $q->whereRaw("LOWER(TRIM(COALESCE(level, ''))) NOT IN ({$mitraPlaceholders})", User::MITRA_LEVELS)
                  ->whereRaw("TRIM(COALESCE(level, '')) != ''");
            })
            ->pluck('id');

        foreach ($adminIds as $adminId) {
            Notification::create([
                'user_id'    => (int) $adminId,
                'title'      => $title,
                'message'    => "{$actorName} memperbarui pesanan {$orderRef} - {$summary}.",
                'type'       => 'order',
                'is_read'    => false,
                'created_at' => now(),
            ]);
        }
    }
}
