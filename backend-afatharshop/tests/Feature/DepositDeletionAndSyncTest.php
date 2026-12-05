<?php

namespace Tests\Feature;

use App\Models\BankAccount;
use App\Models\Brand;
use App\Models\Category;
use App\Models\DepositTransaction;
use App\Models\Invoice;
use App\Models\Order;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Supplier;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class DepositDeletionAndSyncTest extends TestCase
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

    private function seedScenario(): array
    {
        $password = Hash::make('secret123');

        $owner = User::create([
            'nama'      => 'Owner',
            'email'     => 'owner-dep@test.local',
            'password'  => $password,
            'level'     => 'owner',
            'is_active' => true,
        ]);
        $finance = User::create([
            'nama'      => 'Finance',
            'email'     => 'finance-dep@test.local',
            'password'  => $password,
            'level'     => 'finance',
            'is_active' => true,
        ]);
        $mitra = User::create([
            'nama'            => 'Mitra Deposit',
            'email'           => 'mitra-dep@test.local',
            'password'        => $password,
            'level'           => 'Agen',
            'deposit_balance' => 0,
            'is_active'       => true,
        ]);

        $bank = BankAccount::create([
            'bank_name'      => 'BCA',
            'account_number' => '1234567890',
            'account_holder' => 'Afatharshop',
            'type'           => 'public',
            'is_active'      => true,
        ]);

        $supplier = Supplier::create(['name' => 'Garmen Uji', 'city' => 'Solo']);
        $brand = Brand::create(['name' => 'Brand Dep', 'supplier_id' => $supplier->id, 'is_active' => true]);
        $category = Category::create(['name' => 'Dress', 'slug' => 'dress-dep']);
        $product = Product::create([
            'brand_id'       => $brand->id,
            'category_id'    => $category->id,
            'name'           => 'Artikel Gamis',
            'price'          => 200000,
            'min_dp_percent' => 30,
            'termin_count'   => 2,
            'status'         => 'pre_order',
            'is_active'      => true,
        ]);
        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'model'      => 'Busui',
            'color'      => 'Maroon',
            'size'       => 'M',
            'sku'        => 'DEP-TEST-1',
            'stock'      => 20,
            'price'      => 200000,
            'is_active'  => true,
        ]);

        return [
            'owner'        => $owner,
            'finance'      => $finance,
            'mitra'        => $mitra,
            'bank'         => $bank,
            'product'      => $product,
            'variant'      => $variant,
            'ownerToken'   => $this->loginToken($owner->email),
            'financeToken' => $this->loginToken($finance->email),
            'mitraToken'   => $this->loginToken($mitra->email, '/api/auth/login'),
        ];
    }

    public function test_owner_delete_deposit_reduces_balance_to_zero_and_reverts_paid_bill(): void
    {
        $ctx = $this->seedScenario();

        // 1. Mitra top-up deposit Rp 500.000 & Finance ACC
        $depCreate = $this->asToken($ctx['mitraToken'])->postJson('/api/my/deposits', [
            'amount'          => 500000,
            'bank_account_id' => $ctx['bank']->id,
            'proof_url'       => 'uploads/proof/test.jpg',
        ]);
        $depCreate->assertStatus(201);
        $depositId = $depCreate->json('data.id');

        $this->asToken($ctx['financeToken'])
            ->patchJson("/api/management/deposits/{$depositId}/verify", ['status' => 'ACC'])
            ->assertStatus(200)
            ->assertJsonPath('data.balance_after', 500000);

        // 2. Create manual order (subtotal Rp 400.000 -> DP 30% = Rp 120.000)
        $orderRes = $this->asToken($ctx['financeToken'])->postJson('/api/management/orders', [
            'user_id'          => $ctx['mitra']->id,
            'order_number'     => 'INV-8801',
            'invoice'          => 'INV-8801',
            'subtotal'         => 400000,
            'shipping_cost'    => 0,
            'total_amount'     => 400000,
            'dp_pct'           => 30,
            'status'           => 'Menunggu DP',
            'marketing_status' => 'ACC',
            'items'            => [
                [
                    'product_id'         => $ctx['product']->id,
                    'product_variant_id' => $ctx['variant']->id,
                    'quantity'           => 2,
                    'unit_price'         => 200000,
                    'subtotal'           => 400000,
                ],
            ],
        ]);
        $orderRes->assertStatus(201);
        $orderId = $orderRes->json('data.id');
        $dpInstallmentId = $orderRes->json('data.invoice.installments.0.id');

        // 3. Mitra pays DP (Rp 120.000) via deposit -> deposit_balance becomes Rp 380.000
        $payRes = $this->asToken($ctx['mitraToken'])->postJson('/api/my/payments/deposit', [
            'order_id'       => $orderId,
            'installment_id' => $dpInstallmentId,
            'amount'         => 120000,
        ]);
        $payRes->assertStatus(201);
        $this->assertEquals(380000.0, (float) User::find($ctx['mitra']->id)->deposit_balance);

        // 4. Owner deletes the deposit -> balance MUST be Rp 0 & DP bill MUST revert to active/unpaid
        $delRes = $this->asToken($ctx['ownerToken'])
            ->deleteJson("/api/management/deposits/{$depositId}");
        $delRes->assertStatus(200)
            ->assertJsonPath('data.deposit_balance', 0);

        $this->assertEquals(0.0, (float) User::find($ctx['mitra']->id)->deposit_balance);
        $this->assertDatabaseMissing('deposit_transactions', ['user_id' => $ctx['mitra']->id]);
        $this->assertDatabaseMissing('payments', ['invoice_id' => Invoice::where('order_id', $orderId)->value('id')]);

        $freshOrder = Order::with('invoice.installments')->findOrFail($orderId);
        $this->assertEquals('Menunggu DP', $freshOrder->status);
        $this->assertEquals(0.0, (float) $freshOrder->invoice->paid_amount);
        $this->assertEquals(400000.0, (float) $freshOrder->invoice->outstanding_amount);
        $this->assertEquals('belum_lunas', $freshOrder->invoice->status);
        $dpInst = $freshOrder->invoice->installments->firstWhere('type', 'dp');
        $this->assertEquals(0.0, (float) $dpInst->paid_amount);
        $this->assertEquals('belum_bayar', $dpInst->status);
    }

    public function test_owner_delete_deposit_with_partial_remaining_credit_preserves_valid_payments_then_reverts_when_last_deleted(): void
    {
        $ctx = $this->seedScenario();

        // Create 2 approved deposits: Rp 300.000 and Rp 400.000 (total Rp 700.000)
        $dep1 = DepositTransaction::create([
            'user_id' => $ctx['mitra']->id, 'type' => 'deposit', 'amount' => 300000,
            'status' => 'disetujui', 'balance_before' => 0, 'balance_after' => 300000, 'created_at' => now(),
        ]);
        $dep2 = DepositTransaction::create([
            'user_id' => $ctx['mitra']->id, 'type' => 'deposit', 'amount' => 400000,
            'status' => 'disetujui', 'balance_before' => 300000, 'balance_after' => 700000, 'created_at' => now(),
        ]);
        $ctx['mitra']->update(['deposit_balance' => 700000]);

        // Create order and pay DP Rp 200.000 via deposit -> remaining balance Rp 500.000
        $orderRes = $this->asToken($ctx['financeToken'])->postJson('/api/management/orders', [
            'user_id'      => $ctx['mitra']->id,
            'order_number' => 'INV-8802',
            'subtotal'     => 400000,
            'total_amount' => 400000,
            'dp_pct'       => 50,
            'items'        => [[
                'product_id' => $ctx['product']->id, 'product_variant_id' => $ctx['variant']->id,
                'quantity' => 2, 'unit_price' => 200000, 'subtotal' => 400000,
            ]],
        ]);
        $orderId = $orderRes->json('data.id');
        $dpId = $orderRes->json('data.invoice.installments.0.id');

        $this->asToken($ctx['mitraToken'])->postJson('/api/my/payments/deposit', [
            'order_id' => $orderId, 'installment_id' => $dpId, 'amount' => 200000,
        ])->assertStatus(201);

        // Delete dep1 (300k): 500k >= 300k, so invoice stays paid and balance becomes 200k
        $this->asToken($ctx['ownerToken'])
            ->deleteJson("/api/management/deposits/{$dep1->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.deposit_balance', 200000);
        $this->assertEquals('Produksi', Order::find($orderId)->status);

        // Delete dep2 (400k): 200k < 400k -> reverts invoice DP & resets balance to 0
        $this->asToken($ctx['ownerToken'])
            ->deleteJson("/api/management/deposits/{$dep2->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.deposit_balance', 0);

        $freshOrder = Order::with('invoice')->findOrFail($orderId);
        $this->assertEquals('Menunggu DP', $freshOrder->status);
        $this->assertEquals(400000.0, (float) $freshOrder->invoice->outstanding_amount);
        $this->assertEquals(0.0, (float) User::find($ctx['mitra']->id)->deposit_balance);
    }
}
