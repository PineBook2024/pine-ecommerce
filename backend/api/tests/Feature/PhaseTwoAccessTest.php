<?php

namespace Tests\Feature;

use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PhaseTwoAccessTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
        Notification::fake();
    }

    private function applicant(): User
    {
        $user = User::factory()->create();
        $user->assignRole('customer');
        Sanctum::actingAs($user, ['customer']);

        return $user;
    }

    private function apply(): int
    {
        return $this->postJson('/api/v1/seller/applications', ['proposed_name' => 'Independent Press', 'entity_type' => 'publisher', 'country' => 'US', 'agreement_version' => 'development-v1'])->assertOk()->json('data.id');
    }

    private function staff(string $role = 'catalog_moderator'): User
    {
        $user = User::factory()->create(['two_factor_confirmed_at' => now()]);
        $user->assignRole($role);
        Sanctum::actingAs($user, ['mfa']);

        return $user;
    }

    public function test_auth_01_unverified_registration_cannot_self_assign_seller(): void
    {
        $response = $this->postJson('/api/v1/auth/register', ['name' => 'Reader', 'email' => 'Reader@Example.test', 'password' => 'StrongPassword123', 'password_confirmation' => 'StrongPassword123', 'channel' => 'native', 'role' => 'super_admin']);
        $response->assertOk();
        $user = User::where('email', 'reader@example.test')->firstOrFail();
        $this->assertTrue($user->hasRole('customer'));
        $this->assertFalse($user->hasRole('super_admin'));
        $this->assertNull($user->email_verified_at);
        Sanctum::actingAs($user);
        $this->postJson('/api/v1/seller/applications', [])->assertForbidden();
        $this->postJson('/api/v1/auth/register', ['name' => 'Duplicate', 'email' => 'READER@example.test', 'password' => 'StrongPassword123', 'password_confirmation' => 'StrongPassword123'])->assertUnprocessable();
    }

    public function test_auth_02_bad_credentials_are_generic_and_rate_limited(): void
    {
        for ($i = 0; $i < 10; $i++) {
            $this->postJson('/api/v1/auth/login', ['email' => 'absent@example.test', 'password' => 'wrong'])->assertUnprocessable();
        }
        $this->postJson('/api/v1/auth/login', ['email' => 'absent@example.test', 'password' => 'wrong'])->assertStatus(429);
        $this->assertDatabaseHas('audit_events', ['action' => 'identity.login_failed']);
        $this->assertStringNotContainsString('absent@example.test', DB::table('audit_events')->pluck('metadata')->join(''));
    }

    public function test_auth_03_reset_tokens_expire_and_are_one_time(): void
    {
        $user = User::factory()->create();
        $token = Password::createToken($user);
        $payload = ['email' => $user->email, 'token' => $token, 'password' => 'NewPassword12345', 'password_confirmation' => 'NewPassword12345'];
        $this->travel(61)->minutes();
        $this->postJson('/api/v1/auth/reset-password', $payload)->assertUnprocessable();
        $this->travelBack();
        $payload['token'] = Password::createToken($user);
        $this->postJson('/api/v1/auth/reset-password', $payload)->assertOk();
        $this->postJson('/api/v1/auth/reset-password', $payload)->assertUnprocessable();
    }

    public function test_role_and_tenant_context_require_active_approved_membership(): void
    {
        $owner = $this->applicant();
        $this->getJson('/api/v1/seller/context')->assertForbidden();
        $id = $this->apply();
        $seller = DB::table('seller_applications')->find($id)->seller_id;
        foreach (['pending', 'rejected', 'suspended'] as $status) {
            DB::table('sellers')->where('id', $seller)->update(['status' => $status]);
            $this->getJson('/api/v1/seller/dashboard')->assertForbidden();
        }
        DB::table('sellers')->where('id', $seller)->update(['status' => 'approved']);
        $this->getJson('/api/v1/seller/context')->assertOk()->assertJsonCount(1, 'data');
        $this->postJson('/api/v1/seller/context/select', ['seller_id' => $seller])->assertOk();
        $this->getJson('/api/v1/seller/dashboard')->assertOk();
        $this->postJson('/api/v1/seller/context/select', ['seller_id' => 99999])->assertNotFound();
        $this->withHeader('X-Seller-ID', '99999')->getJson('/api/v1/seller/dashboard')->assertNotFound();
        $this->flushHeaders();
        DB::table('seller_members')->where('user_id', $owner->id)->update(['membership_status' => 'suspended']);
        $this->getJson('/api/v1/seller/dashboard')->assertForbidden();
        $this->getJson('/api/v1/auth/me')->assertOk();
    }

    public function test_admin_approval_is_idempotent_and_never_grants_implicit_tenant_access(): void
    {
        $owner = $this->applicant();
        $id = $this->apply();
        $this->postJson('/api/v1/admin/seller-applications/'.$id.'/approve')->assertForbidden();
        $staff = $this->staff();
        $this->getJson('/api/v1/admin/seller-applications?status=pending')->assertOk()->assertJsonPath('meta.total', 1);
        $this->postJson('/api/v1/admin/seller-applications/'.$id.'/approve')->assertOk();
        $this->postJson('/api/v1/admin/seller-applications/'.$id.'/approve')->assertOk()->assertJsonPath('meta.idempotent', true);
        $this->assertDatabaseCount('sellers', 1);
        $this->assertDatabaseCount('seller_members', 1);
        $this->assertTrue($owner->fresh()->hasRole('seller_owner'));
        $this->getJson('/api/v1/seller/dashboard')->assertForbidden();
        $seller = DB::table('seller_applications')->find($id)->seller_id;
        $this->postJson('/api/v1/admin/sellers/'.$seller.'/suspend', ['reason' => 'Account review required'])->assertForbidden();
        $this->staff('super_admin');
        $this->postJson('/api/v1/admin/sellers/'.$seller.'/suspend', ['reason' => 'Account review required', 'bank_password' => 'NEVER_LOG'])->assertOk();
        $this->assertDatabaseHas('audit_events', ['action' => 'seller.approved', 'actor_user_id' => $staff->id, 'target_type' => 'seller', 'target_id' => (string) $seller]);
        $this->assertDatabaseHas('audit_events', ['action' => 'seller.suspended']);
        $this->assertStringNotContainsString('NEVER_LOG', DB::table('audit_events')->pluck('metadata')->join(''));
    }

    public function test_rejection_requires_reason_and_finance_cannot_review(): void
    {
        $owner = $this->applicant();
        $id = $this->apply();
        $this->staff('finance_admin');
        $this->postJson('/api/v1/admin/seller-applications/'.$id.'/approve')->assertForbidden();
        $this->staff();
        $this->postJson('/api/v1/admin/seller-applications/'.$id.'/reject')->assertUnprocessable();
        $this->postJson('/api/v1/admin/seller-applications/'.$id.'/reject', ['rejection_reason' => 'Please clarify your organization.'])->assertOk();
        $this->postJson('/api/v1/admin/seller-applications/'.$id.'/approve')->assertConflict();
        $this->assertDatabaseHas('audit_events', ['action' => 'seller.rejected']);
        Sanctum::actingAs($owner);
        $this->getJson('/api/v1/seller/applications/me')->assertOk()->assertJsonPath('data.0.status', 'rejected');
        $this->getJson('/api/v1/seller/dashboard')->assertForbidden();
    }

    public function test_tenant_02_read_only_member_cannot_mutate_organization_resources(): void
    {
        $owner = $this->applicant();
        $id = $this->apply();
        $seller = DB::table('seller_applications')->find($id)->seller_id;
        DB::table('sellers')->where('id', $seller)->update(['status' => 'approved']);
        DB::table('seller_members')->where('user_id', $owner->id)->update(['member_role' => 'viewer']);
        $this->getJson('/api/v1/seller/dashboard')->assertOk();
        $this->postJson('/api/v1/seller/books', [])->assertForbidden();
        $this->patchJson('/api/v1/seller/members/1', ['member_role' => 'owner'])->assertNotFound();
    }

    public function test_spa_login_uses_session_without_issuing_bearer_token_and_logout_invalidates_it(): void
    {
        $user = User::factory()->create();
        $this->withHeader('Origin', 'http://localhost:3000')->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => 'password', 'channel' => 'spa'])->assertOk()->assertJsonMissingPath('data.token');
        $this->assertAuthenticatedAs($user, 'web');
        $this->assertDatabaseCount('personal_access_tokens', 0);
        $this->getJson('/api/v1/auth/me')->assertOk();
        $this->postJson('/api/v1/auth/logout')->assertOk();
        $this->assertGuest('web');
    }

    public function test_browser_csrf_and_cors_boundaries(): void
    {
        // Laravel normally bypasses CSRF in tests; enable the actual middleware check.
        $this->app->detectEnvironment(fn () => 'local');
        $this->withHeader('Origin', 'http://localhost:3000')->postJson('/api/v1/auth/login', ['channel' => 'spa'])->assertStatus(419);
        $response = $this->withHeaders(['Origin' => 'https://evil.example', 'Access-Control-Request-Method' => 'POST'])->options('/api/v1/auth/login');
        $this->assertNotSame('https://evil.example', $response->headers->get('Access-Control-Allow-Origin'));
    }

    public function test_verification_resend_has_its_own_rate_limit(): void
    {
        $user = User::factory()->unverified()->create();
        Sanctum::actingAs($user);

        for ($attempt = 0; $attempt < 7; $attempt++) {
            $this->getJson('/api/v1/auth/me')->assertOk();
        }

        $this->postJson('/api/v1/auth/email/verification-notification')->assertOk();
        Notification::assertSentTo($user, VerifyEmail::class);

        for ($attempt = 0; $attempt < 5; $attempt++) {
            $this->postJson('/api/v1/auth/resend-verification')->assertOk();
        }

        $this->postJson('/api/v1/auth/email/verification-notification')->assertStatus(429);
    }

    public function test_signed_verification_callback_rejects_tampering_and_expiry(): void
    {
        $this->withoutMiddleware(ThrottleRequests::class);
        config()->set('app.url', 'https://storeapi.pinedigitalhub.com');
        $user = User::factory()->unverified()->create();
        $url = (new VerifyEmail)->toMail($user)->actionUrl;
        $this->assertStringStartsWith('https://storeapi.pinedigitalhub.com/api/v1/auth/email/verify/', $url);
        $path = parse_url($url, PHP_URL_PATH).'?'.parse_url($url, PHP_URL_QUERY);
        $this->get($path.'x')->assertForbidden();
        $this->assertNull($user->fresh()->email_verified_at);
        $this->travel(61)->minutes();
        $this->get($path)->assertForbidden();
        $this->travelBack();
        $this->get($path)->assertRedirect(config('app.frontend_url').'/login?verified=1');
        $this->assertNotNull($user->fresh()->email_verified_at);
    }

    public function test_expired_native_token_is_unauthenticated(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('native', ['customer'], now()->subMinute())->plainTextToken;
        $this->withToken($token)->getJson('/api/v1/auth/me')->assertUnauthorized();
    }

    public function test_browser_session_cannot_use_transient_token_to_bypass_mfa_challenge(): void
    {
        $user = User::factory()->create(['two_factor_confirmed_at' => now()]);
        $user->assignRole('super_admin');
        $this->actingAs($user, 'web')->withHeader('Origin', 'http://localhost:3000');
        $this->getJson('/api/v1/admin/seller-applications')->assertForbidden();
        $this->withSession(['mfa_user_id' => $user->id])->getJson('/api/v1/admin/seller-applications')->assertOk();
    }

    public function test_multiple_organizations_are_scoped_to_membership_and_own_status_is_private(): void
    {
        $first = $this->applicant();
        $firstApplication = $this->apply();
        $second = $this->applicant();
        $secondApplication = $this->apply();
        $a = DB::table('seller_applications')->find($firstApplication)->seller_id;
        $b = DB::table('seller_applications')->find($secondApplication)->seller_id;
        DB::table('sellers')->whereIn('id', [$a, $b])->update(['status' => 'approved']);
        Sanctum::actingAs($first);
        $this->getJson('/api/v1/seller/applications/me')->assertJsonCount(1, 'data')->assertJsonPath('data.0.applicant_user_id', $first->id);
        $this->postJson('/api/v1/seller/context/select', ['seller_id' => $b])->assertNotFound();
        DB::table('seller_members')->insert(['seller_id' => $b, 'user_id' => $first->id, 'member_role' => 'publisher_manager', 'role' => 'publisher_manager', 'membership_status' => 'active', 'added_by' => $second->id]);
        $this->getJson('/api/v1/seller/context')->assertJsonCount(2, 'data');
        $this->postJson('/api/v1/seller/context/select', ['seller_id' => $b])->assertOk()->assertJsonPath('data.member_role', 'publisher_manager');
        $this->withHeader('X-Seller-ID', (string) $b)->getJson('/api/v1/seller/dashboard')->assertOk()->assertJsonPath('data.seller.id', $b);
    }
}
