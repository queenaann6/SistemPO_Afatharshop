<?php

namespace Tests\Feature;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Invoice;
use App\Models\Order;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Supplier;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class AccountPermissionsAndOrderGroupingTest extends TestCase
{
    use RefreshDatabase;

    private function resetJwtGuardState(): void
    {
        $guard = auth('api');
        $guard->forgetUser();
        if (method_exists($guard, 'unsetToken')) {
            $guard->unsetToken();
        }
        foreach (['tymon.jwt', 'tymon.jwt.auth'] as $binding) {
            if (app()->bound($binding)) {
                $instance = app($binding);
                if (method_exists($instance, 'unsetToken')) {
                    $instance->unsetToken();
                }
            }
        }
    }

    private function asToken(string $token): self
    {
        $this->resetJwtGuardState();

        return $this->withHeaders([
            'Authorization' => 'Bearer ' . $token,
            'Accept'        => 'application/json',
        ]);
    }

    private function loginToken(string $email, string $endpoint = '/api/admin/login'): string
    {
        $this->resetJwtGuardState();
        $payload = $endpoint === '/api/admin/login'
            ? ['email' => $email, 'password' => 'secret123']
            : ['login' => $email, 'password' => 'secret123'];

        $res = $this->postJson($endpoint, $payload);
        $res->assertStatus(200)->assertJsonPath('success', true);

        $token = (string) $res->json('token');
        $this->resetJwtGuardState();

        return $token;
    }

    private function seedActorsAndCatalog(): array
    {
        $password = Hash::make('secret123');

        $owner = User::create([
            'nama'      => 'Owner',
            'email'     => 'owner@test.local',
            'password'  => $password,
            'level'     => 'owner',
            'is_active' => true,
        ]);
        $marketing = User::create([
            'nama'      => 'Admin Marketing',
            'email'     => 'marketing@test.local',
            'password'  => $password,
            'level'     => 'marketing',
            'is_active' => true,
        ]);
        $finance = User::create([
            'nama'      => 'Admin Finance',
            'email'     => 'finance@test.local',
            'password'  => $password,
            'level'     => 'finance',
            'is_active' => true,
        ]);
        $mitra = User::create([
            'nama'      => 'Mitra Aktif',
            'email'     => 'mitra@test.local',
            'password'  => $password,
            'level'     => 'Agen',
            'phone'     => '081200001111',
            'city'      => 'Solo',
            'is_active' => true,
        ]);

        $supplier = Supplier::create(['name' => 'Garmen Solo', 'city' => 'Solo']);
        $brand = Brand::create([
            'name'           => 'Brand Uji',
            'supplier_id'    => $supplier->id,
            'discount_type'  => 'pct',
            'discount_value' => 30,
            'is_active'      => true,
        ]);
        $category = Category::create(['name' => 'Dress', 'slug' => 'dress-uji']);

        $productA = Product::create([
            'brand_id'       => $brand->id,
            'category_id'    => $category->id,
            'name'           => 'Artikel Gamis A',
            'price'          => 200000,
            'min_dp_percent' => 30,
            'termin_count'   => 2,
            'status'         => 'pre_order',
            'is_active'      => true,
        ]);
        $varA1 = ProductVariant::create([
            'product_id' => $productA->id,
            'model'      => 'Busui',
            'color'      => 'Maroon',
            'size'       => 'M',
            'sku'        => 'ART-A-1',
            'stock'      => 20,
            'price'      => 200000,
            'is_active'  => true,
        ]);
        $varA2 = ProductVariant::create([
            'product_id' => $productA->id,
            'model'      => 'Non-Busui',
            'color'      => 'Navy',
            'size'       => 'L',
            'sku'        => 'ART-A-2',
            'stock'      => 20,
            'price'      => 215000,
            'is_active'  => true,
        ]);

        $productB = Product::create([
            'brand_id'       => $brand->id,
            'category_id'    => $category->id,
            'name'           => 'Artikel Koko B',
            'price'          => 150000,
            'min_dp_percent' => 30,
            'termin_count'   => 2,
            'status'         => 'pre_order',
            'is_active'      => true,
        ]);
        $varB1 = ProductVariant::create([
            'product_id' => $productB->id,
            'model'      => 'Reguler',
            'color'      => 'Putih',
            'size'       => 'XL',
            'sku'        => 'ART-B-1',
            'stock'      => 20,
            'price'      => 150000,
            'is_active'  => true,
        ]);

        return [
            'owner'          => $owner,
            'marketing'      => $marketing,
            'finance'        => $finance,
            'mitra'          => $mitra,
            'productA'       => $productA,
            'varA1'          => $varA1,
            'varA2'          => $varA2,
            'productB'       => $productB,
            'varB1'          => $varB1,
            'ownerToken'     => $this->loginToken($owner->email),
            'marketingToken' => $this->loginToken($marketing->email),
            'financeToken'   => $this->loginToken($finance->email),
            'mitraToken'     => $this->loginToken($mitra->email, '/api/auth/login'),
        ];
    }

    public function test_admin_cannot_delete_any_account_while_owner_can(): void
    {
        $ctx = $this->seedActorsAndCatalog();

        // Admin Marketing & Finance cannot delete Mitra or Team accounts
        $this->asToken($ctx['marketingToken'])
            ->deleteJson("/api/management/users/{$ctx['mitra']->id}")
            ->assertStatus(403);

        $this->asToken($ctx['financeToken'])
            ->deleteJson("/api/management/users/{$ctx['mitra']->id}")
            ->assertStatus(403);

        $this->asToken($ctx['financeToken'])
            ->deleteJson("/api/management/users/{$ctx['marketing']->id}")
            ->assertStatus(403);

        // Admin CAN create & edit Mitra accounts
        $createRes = $this->asToken($ctx['marketingToken'])->postJson('/api/management/users', [
            'nama'     => 'Mitra Baru',
            'email'    => 'mitrabaru@test.local',
            'role'     => 'mitra',
            'level'    => 'reseller',
            'password' => 'secret123',
        ]);
        $createRes->assertStatus(201);
        $newMitraId = $createRes->json('data.id');

        $this->asToken($ctx['financeToken'])->putJson("/api/management/users/{$newMitraId}", [
            'nama'      => 'Mitra Baru Diedit',
            'is_active' => false,
        ])->assertStatus(200)->assertJsonPath('data.is_active', false);

        // Owner CAN delete account
        $this->asToken($ctx['ownerToken'])
            ->deleteJson("/api/management/users/{$newMitraId}")
            ->assertStatus(200);
        $this->assertDatabaseMissing('users', ['id' => $newMitraId]);
    }

    public function test_deactivation_blocked_with_active_unpaid_bills_and_deactivated_account_blocked_everywhere(): void
    {
        $ctx = $this->seedActorsAndCatalog();

        // Create an active manual order for Mitra (unpaid invoice)
        $orderRes = $this->asToken($ctx['marketingToken'])->postJson('/api/management/orders', [
            'user_id'          => $ctx['mitra']->id,
            'order_number'     => 'INV-9001',
            'subtotal'         => 320000,
            'shipping_cost'    => 0,
            'total_amount'     => 320000,
            'dp_pct'           => 30,
            'status'           => 'Menunggu DP',
            'marketing_status' => 'ACC',
            'items'            => [
                [
                    'product_id'         => $ctx['productA']->id,
                    'product_variant_id' => $ctx['varA1']->id,
                    'quantity'           => 2,
                    'unit_price'         => 200000,
                    'discount_nominal'   => 80000,
                    'subtotal'           => 320000,
                ],
            ],
        ]);
        $orderRes->assertStatus(201);
        $orderId = $orderRes->json('data.id');

        // Deactivation MUST fail with 422 while invoice is unpaid
        $failDeact = $this->asToken($ctx['ownerToken'])->putJson("/api/management/users/{$ctx['mitra']->id}", [
            'is_active' => false,
        ]);
        $failDeact->assertStatus(422)
            ->assertJsonPath('success', false);
        $this->assertStringContainsString('tagihan aktif', strtolower((string) $failDeact->json('message')));
        $this->assertTrue((bool) User::find($ctx['mitra']->id)->is_active);

        // Mark invoice as lunas -> now deactivation succeeds
        $invoice = Invoice::where('order_id', $orderId)->firstOrFail();
        $invoice->update([
            'paid_amount'        => 320000,
            'outstanding_amount' => 0,
            'status'             => 'lunas',
        ]);
        Order::where('id', $orderId)->update(['status' => 'Lunas']);

        $okDeact = $this->asToken($ctx['marketingToken'])->putJson("/api/management/users/{$ctx['mitra']->id}", [
            'is_active' => false,
        ]);
        $okDeact->assertStatus(200)->assertJsonPath('data.is_active', false);
        $this->assertFalse((bool) User::find($ctx['mitra']->id)->is_active);

        // Deactivated mitra cannot login
        $this->resetJwtGuardState();
        $this->postJson('/api/auth/login', [
            'login'    => $ctx['mitra']->email,
            'password' => 'secret123',
        ])->assertStatus(403);

        // Existing token of deactivated mitra is blocked from me, refresh, and transactions
        $this->asToken($ctx['mitraToken'])
            ->getJson('/api/auth/me')
            ->assertStatus(403)
            ->assertJsonPath('code', 'ACCOUNT_INACTIVE');

        $this->asToken($ctx['mitraToken'])
            ->postJson('/api/orders', [
                'total_amount' => 200000,
                'subtotal'     => 200000,
                'items'        => [
                    [
                        'product_id'         => $ctx['productA']->id,
                        'product_variant_id' => $ctx['varA1']->id,
                        'quantity'           => 1,
                        'unit_price'         => 200000,
                        'subtotal'           => 200000,
                    ],
                ],
            ])
            ->assertStatus(403)
            ->assertJsonPath('code', 'ACCOUNT_INACTIVE');

        // Admin also cannot place a manual order or deposit for deactivated mitra
        $this->asToken($ctx['marketingToken'])
            ->postJson('/api/management/orders', [
                'user_id'          => $ctx['mitra']->id,
                'subtotal'         => 160000,
                'total_amount'     => 160000,
                'items'            => [
                    [
                        'product_id'         => $ctx['productA']->id,
                        'product_variant_id' => $ctx['varA1']->id,
                        'quantity'           => 1,
                        'unit_price'         => 200000,
                        'discount_nominal'   => 40000,
                        'subtotal'           => 160000,
                    ],
                ],
            ])
            ->assertStatus(422);

        // Deactivated admin account is also blocked from management routes even with active JWT
        $this->asToken($ctx['ownerToken'])->putJson("/api/management/users/{$ctx['finance']->id}", [
            'is_active' => false,
        ])->assertStatus(200)->assertJsonPath('data.is_active', false);

        $this->asToken($ctx['financeToken'])
            ->getJson('/api/management/users')
            ->assertStatus(403)
            ->assertJsonPath('code', 'ACCOUNT_INACTIVE');
    }

    public function test_grouped_same_article_manual_order_keeps_accurate_items_totals_and_installments(): void
    {
        $ctx = $this->seedActorsAndCatalog();

        // Two different models/variants of Artikel Gamis A merged into 1 single invoice
        $resSameArticle = $this->asToken($ctx['marketingToken'])->postJson('/api/management/orders', [
            'user_id'          => $ctx['mitra']->id,
            'order_number'     => 'INV-9501',
            'invoice'          => 'INV-9501',
            'subtotal'         => 664000, // (2 * 160k) + (2 * 172k)
            'shipping_cost'    => 0,
            'total_amount'     => 664000,
            'dp_pct'           => 30,
            'status'           => 'Menunggu DP',
            'marketing_status' => 'ACC',
            'items'            => [
                [
                    'product_id'             => $ctx['productA']->id,
                    'product_variant_id'     => $ctx['varA1']->id,
                    'quantity'               => 2,
                    'unit_price'             => 200000,
                    'addon_nominal'          => 0,
                    'fee'                    => -80000,
                    'discount_nominal'       => 80000,
                    'brand_discount_nominal' => 120000,
                    'subtotal'               => 320000,
                ],
                [
                    'product_id'             => $ctx['productA']->id,
                    'product_variant_id'     => $ctx['varA2']->id,
                    'quantity'               => 2,
                    'unit_price'             => 215000,
                    'addon_nominal'          => 0,
                    'fee'                    => -86000,
                    'discount_nominal'       => 86000,
                    'brand_discount_nominal' => 129000,
                    'subtotal'               => 344000,
                ],
            ],
        ]);

        $resSameArticle->assertStatus(201)
            ->assertJsonPath('data.order_number', 'INV-9501')
            ->assertJsonPath('data.invoice.invoice_number', 'INV-9501')
            ->assertJsonPath('data.subtotal', 664000)
            ->assertJsonPath('data.total_amount', 664000)
            ->assertJsonPath('data.fee_mitra_total', 166000)
            ->assertJsonPath('data.brand_discount_total', 249000)
            ->assertJsonPath('data.fee_company_total', 83000);

        $this->assertCount(2, $resSameArticle->json('data.items'));
        $installments = $resSameArticle->json('data.invoice.installments');
        $this->assertCount(2, $installments);
        $this->assertEquals(664000, array_sum(array_column($installments, 'amount')));
    }
}
