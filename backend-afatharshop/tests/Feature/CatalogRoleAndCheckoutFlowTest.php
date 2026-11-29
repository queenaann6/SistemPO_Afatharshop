<?php

namespace Tests\Feature;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Level;
use App\Models\PoBatch;
use App\Models\Product;
use App\Models\Supplier;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class CatalogRoleAndCheckoutFlowTest extends TestCase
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
            'Accept' => 'application/json',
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

    private function createUsers(): array
    {
        $password = Hash::make('secret123');

        $owner = User::create([
            'nama' => 'Owner Test',
            'email' => 'owner@afathar.test',
            'password' => $password,
            'level' => 'owner',
            'is_active' => true,
        ]);
        $marketing = User::create([
            'nama' => 'Purchasing Test',
            'email' => 'purchasing@afathar.test',
            'password' => $password,
            'level' => 'marketing',
            'is_active' => true,
        ]);
        $finance = User::create([
            'nama' => 'Finance Test',
            'email' => 'finance@afathar.test',
            'password' => $password,
            'level' => 'finance',
            'is_active' => true,
        ]);
        $mitra = User::create([
            'nama' => 'Mitra Pending',
            'email' => 'mitra@afathar.test',
            'password' => $password,
            'level' => 'Agen',
            'phone' => '081299990001',
            'city' => 'Bekasi',
            'is_active' => false,
        ]);

        return [
            'owner' => $owner,
            'marketing' => $marketing,
            'finance' => $finance,
            'mitra' => $mitra,
            'ownerToken' => $this->loginToken($owner->email),
            'marketingToken' => $this->loginToken($marketing->email),
            'financeToken' => $this->loginToken($finance->email),
        ];
    }

    public function test_catalog_shipping_estimate_and_all_fields_persist_across_create_and_edit(): void
    {
        $users = $this->createUsers();
        $supplier = Supplier::create(['name' => 'Garmen Test', 'city' => 'Solo']);
        $brand = Brand::create(['name' => 'Coverme Test', 'supplier_id' => $supplier->id, 'is_active' => true]);
        $category = Category::create(['name' => 'Abaya Test', 'slug' => 'abaya-test']);
        $batch = PoBatch::create([
            'brand_id' => $brand->id,
            'name' => 'Batch Dec 2026',
            'start_date' => '2026-12-01',
            'close_date' => '2026-12-15',
            'estimated_shipment' => '2026-12-28',
            'status' => 'open',
        ]);

        // 1. Create product with text shipping estimate + all catalog fields
        $createRes = $this->asToken($users['marketingToken'])->postJson('/api/management/products', [
            'title' => 'Abaya Medina PO',
            'brand_id' => $brand->id,
            'category_id' => $category->id,
            'po_batch_id' => $batch->id,
            'series' => 'SERI-MED-2026',
            'price' => 350000,
            'image' => 'https://example.com/main.jpg',
            'image2' => 'https://example.com/gallery2.jpg',
            'reel_url' => 'https://instagram.com/reel/abc',
            'is_sale' => true,
            'discount_percent' => 10,
            'original_price' => 390000,
            'sale_quota' => 25,
            'status' => 'pre_order',
            'open_date' => '2026-12-01',
            'tutup_po' => '2026-12-15 20:00',
            'estimated_shipment' => '14 Hari setelah PO Tutup',
            'description' => 'Deskripsi lengkap produk Abaya Medina',
            'material_detail' => 'Silk premium ringan',
            'payment_stages' => [
                ['label' => 'DP', 'pct' => 30, 'date' => '2026-12-02'],
                ['label' => 'Pelunasan', 'pct' => 70, 'date' => '2026-12-20'],
            ],
            'options' => [
                'colors' => [['name' => 'Maroon', 'hex' => '#541221']],
                'sizes' => ['M', 'L'],
                'models' => [['name' => 'Busui']],
            ],
            'variants' => [
                ['model' => 'Busui', 'color' => 'Maroon', 'size' => 'M', 'sku' => 'COV-MED-BUS-MAR-M', 'stock' => 15, 'price' => 350000, 'addon' => 0],
                ['model' => 'Busui', 'color' => 'Maroon', 'size' => 'L', 'sku' => 'COV-MED-BUS-MAR-L', 'stock' => 20, 'price' => 360000, 'addon' => 10000],
            ],
        ]);

        $createRes->assertStatus(201)->assertJsonPath('success', true);
        $productId = $createRes->json('data.id');
        $this->assertEquals('14 Hari setelah PO Tutup', $createRes->json('data.estimated_shipment'));
        $this->assertEquals('SERI-MED-2026', $createRes->json('data.article_code'));
        $this->assertEquals('Silk premium ringan', $createRes->json('data.material_detail'));
        $this->assertEquals('25', (string) $createRes->json('data.sale_quota'));
        $this->assertEquals('2026-12-01', $createRes->json('data.open_date'));
        $this->assertCount(2, $createRes->json('data.variants'));

        // 2. Edit product with Indonesian month date & updated fields, clearing image2
        $firstVarId = $createRes->json('data.variants.0.id');
        $updateRes = $this->asToken($users['marketingToken'])->putJson("/api/management/products/{$productId}", [
            'title' => 'Abaya Medina PO Revised',
            'brand_id' => $brand->id,
            'category_id' => $category->id,
            'series' => 'SERI-MED-REV',
            'price' => 355000,
            'image' => 'https://example.com/main.jpg',
            'image2' => null,
            'estimated_shipment' => '20 Desember 2026',
            'open_date' => '2026-12-03',
            'sale_quota' => 40,
            'material_detail' => 'Crinkle Airflow premium',
            'description' => 'Deskripsi revisi tersimpan',
            'variants' => [
                ['id' => $firstVarId, 'model' => 'Busui', 'color' => 'Maroon', 'size' => 'M', 'sku' => 'COV-MED-BUS-MAR-M', 'stock' => 30, 'price' => 355000, 'addon' => 5000],
            ],
        ]);

        $updateRes->assertStatus(200)
            ->assertJsonPath('data.title', 'Abaya Medina PO Revised')
            ->assertJsonPath('data.article_code', 'SERI-MED-REV')
            ->assertJsonPath('data.material_detail', 'Crinkle Airflow premium')
            ->assertJsonPath('data.open_date', '2026-12-03')
            ->assertJsonPath('data.shipment_iso', '2026-12-20')
            ->assertJsonPath('data.image2', null);
        $this->assertEquals('40', (string) $updateRes->json('data.sale_quota'));

        // Public products endpoint also serves full fields for edit/detail sync
        $showRes = $this->getJson("/api/products/{$productId}");
        $showRes->assertStatus(200)
            ->assertJsonPath('data.article_code', 'SERI-MED-REV')
            ->assertJsonPath('data.open_date', '2026-12-03')
            ->assertJsonPath('data.shipment_iso', '2026-12-20')
            ->assertJsonPath('data.variants.0.sku', 'COV-MED-BUS-MAR-M')
            ->assertJsonPath('data.variants.0.stock', 30);
    }

    public function test_role_permissions_for_mitra_vs_team_admin_accounts(): void
    {
        $users = $this->createUsers();

        // Admin (marketing & finance) CAN ACC, edit, and deactivate Mitra
        $accRes = $this->asToken($users['marketingToken'])->putJson("/api/management/users/{$users['mitra']->id}", [
            'is_active' => true,
            'level' => 'Sub DB',
            'nama' => 'Mitra Approved',
        ]);
        $accRes->assertStatus(200)->assertJsonPath('data.is_active', true)->assertJsonPath('data.level', 'Sub DB');

        $deactRes = $this->asToken($users['financeToken'])->putJson("/api/management/users/{$users['mitra']->id}", [
            'is_active' => false,
        ]);
        $deactRes->assertStatus(200)->assertJsonPath('data.is_active', false);

        // Admin CANNOT edit, deactivate, create, or delete Team Admin (owner/marketing/finance)
        $this->asToken($users['marketingToken'])->putJson("/api/management/users/{$users['finance']->id}", [
            'is_active' => false,
        ])->assertStatus(403);

        $this->asToken($users['financeToken'])->putJson("/api/management/users/{$users['marketing']->id}", [
            'nama' => 'Hacked Name',
        ])->assertStatus(403);

        $this->asToken($users['marketingToken'])->postJson('/api/management/users', [
            'nama' => 'New Admin Attempt',
            'email' => 'newadmin@afathar.test',
            'role' => 'finance',
            'password' => 'secret123',
        ])->assertStatus(403);

        $this->asToken($users['marketingToken'])->deleteJson("/api/management/users/{$users['finance']->id}")
            ->assertStatus(403);

        // Owner CAN edit, deactivate, and delete Team Admin accounts
        $this->asToken($users['ownerToken'])->putJson("/api/management/users/{$users['finance']->id}", [
            'nama' => 'Finance Edited By Owner',
            'is_active' => false,
        ])->assertStatus(200)
            ->assertJsonPath('data.nama', 'Finance Edited By Owner')
            ->assertJsonPath('data.is_active', false);

        $this->asToken($users['ownerToken'])->deleteJson("/api/management/users/{$users['finance']->id}")
            ->assertStatus(200);
    }

    public function test_mitra_checkout_enters_purchasing_acc_queue(): void
    {
        $users = $this->createUsers();
        $users['mitra']->update(['is_active' => true, 'level' => 'DB All']);
        Level::create(['name' => 'DB All', 'description' => 'Distributor Utama']);
        $mitraToken = $this->loginToken($users['mitra']->email, '/api/auth/login');

        $supplier = Supplier::create(['name' => 'S', 'city' => 'Solo']);
        $brand = Brand::create(['name' => 'Coverme Checkout', 'supplier_id' => $supplier->id, 'is_active' => true]);
        $category = Category::create(['name' => 'Gamis', 'slug' => 'gamis']);

        $prodRes = $this->asToken($users['marketingToken'])->postJson('/api/management/products', [
            'title' => 'Dress Checkout Test',
            'brand_id' => $brand->id,
            'category_id' => $category->id,
            'price' => 250000,
            'status' => 'pre_order',
            'tutup_po' => now()->addDays(7)->toDateString() . ' 23:59',
            'variants' => [
                ['model' => 'Reguler', 'color' => 'Navy', 'size' => 'M', 'sku' => 'COV-CHK-M', 'stock' => 20, 'price' => 250000],
            ],
        ]);
        $prodRes->assertStatus(201);
        $productId = $prodRes->json('data.id');
        $variantId = $prodRes->json('data.variants.0.id');

        $orderRes = $this->asToken($mitraToken)->postJson('/api/orders', [
            'subtotal' => 500000,
            'total_amount' => 500000,
            'shipping_cost' => 0,
            'courier_name' => 'Ditentukan Sebelum Pengiriman',
            'atur_sebelum_kirim' => true,
            'items' => [
                [
                    'product_id' => $productId,
                    'product_variant_id' => $variantId,
                    'quantity' => 2,
                    'unit_price' => 250000,
                    'subtotal' => 500000,
                ],
            ],
        ]);

        $orderRes->assertStatus(201)
            ->assertJsonPath('data.marketing_status', 'PENDING');

        $orderId = $orderRes->json('data.id');

        // Appears in Purchasing management orders endpoint as PENDING awaiting ACC
        $mgmtOrders = $this->asToken($users['marketingToken'])->getJson('/api/management/orders');
        $mgmtOrders->assertStatus(200);
        $found = collect($mgmtOrders->json('data'))->firstWhere('id', $orderId);
        $this->assertNotNull($found);
        $this->assertEquals('PENDING', $found['marketing_status']);

        // Purchasing ACCs the order
        $accConfirm = $this->asToken($users['marketingToken'])->patchJson("/api/management/orders/{$orderId}/status", [
            'marketing_status' => 'ACC',
        ]);
        $accConfirm->assertStatus(200)->assertJsonPath('data.marketing_status', 'ACC');
    }
}
