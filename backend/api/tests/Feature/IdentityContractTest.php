<?php

namespace Tests\Feature;

use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\URL;
use Laravel\Sanctum\Sanctum;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class IdentityContractTest extends TestCase
{
    use RefreshDatabase;

    public function test_register_verify_and_login(): void
    {
        $this->seed(RoleSeeder::class);
        Notification::fake();
        $password = 'TestPassword123!';
        $register = $this->postJson('/api/v1/auth/register', ['name' => 'Reader', 'email' => 'reader@example.test', 'password' => $password, 'password_confirmation' => $password])->assertOk()->assertJsonMissingPath('data.user.password')->assertJsonMissingPath('data.user.two_factor_secret');
        $user = User::where('email', 'reader@example.test')->firstOrFail();
        Notification::assertSentTo($user, VerifyEmail::class);
        Sanctum::actingAs($user, ['customer']);
        $signed = URL::temporarySignedRoute('verification.verify', now()->addMinutes(10), ['id' => $user->id, 'hash' => sha1($user->email)]);
        $this->postJson($signed)->assertOk()->assertJsonPath('data.verified', true);
        $login = $this->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => $password])->assertOk();
        $this->assertNotEmpty($login->json('data.token'));
    }

    public function test_forgot_password_has_no_enumeration_and_sends_reset(): void
    {
        Notification::fake();
        $user = User::factory()->create();
        $first = $this->postJson('/api/v1/auth/forgot-password', ['email' => $user->email])->assertOk()->json();
        $second = $this->postJson('/api/v1/auth/forgot-password', ['email' => 'missing@example.test'])->assertOk()->json();
        $this->assertSame($first['data'], $second['data']);
        Notification::assertSentTo($user, ResetPassword::class);
    }

    public function test_totp_enrollment_requires_password_and_confirmation(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user, ['customer']);
        $this->postJson('/api/v1/auth/two-factor', ['password' => 'wrong'])->assertForbidden();
        $secret = $this->postJson('/api/v1/auth/two-factor', ['password' => 'password'])->assertOk()->json('data.secret');
        $code = (new Google2FA)->getCurrentOtp($secret);
        $this->postJson('/api/v1/auth/two-factor', ['password' => 'password', 'otp' => $code])->assertOk();
        $this->assertNotNull($user->fresh()->two_factor_confirmed_at);
        $this->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => 'password'])->assertUnprocessable();
        $this->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => 'password', 'otp' => $code])->assertOk();
    }

    public function test_openapi_health_and_error_envelope_matches_runtime(): void
    {
        $contract = json_decode(file_get_contents(base_path('../../packages/api-contract/openapi.json')), true, 512, JSON_THROW_ON_ERROR);
        $this->assertArrayHasKey('/health', $contract['paths']);
        $health = $this->getJson('/api/v1/health')->assertOk()->json('data');
        foreach ($contract['components']['schemas']['Health']['required'] as $property) {
            $this->assertArrayHasKey($property, $health);
        }
        $this->getJson('/api/v1/orders')->assertUnauthorized()->assertJsonStructure(['error' => ['code', 'message', 'fields', 'request_id']]);
    }

    public function test_every_documented_operation_matches_an_application_route(): void
    {
        $contract = json_decode(file_get_contents(base_path('../../packages/api-contract/openapi.json')), true, 512, JSON_THROW_ON_ERROR);
        foreach ($contract['paths'] as $path => $operations) {
            $example = preg_replace_callback('/\{(\w+)\}/', fn ($m) => $m[1] === 'provider' ? 'stripe' : (str_starts_with($path, '/checkout/') && $m[1] === 'id' ? '00000000-0000-4000-8000-000000000001' : (in_array($m[1], ['id', 'sku', 'fileId'], true) ? '1' : 'example')), $path);
            foreach (array_keys($operations) as $method) {
                if (! in_array($method, ['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace'], true)) {
                    continue;
                }
                $route = Route::getRoutes()->match(Request::create('/api/v1'.$example, strtoupper($method)));
                $this->assertContains(strtoupper($method), $route->methods(), $method.' '.$path);
            }
        }
    }

    public function test_logout_revokes_current_token(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('web', ['customer'])->plainTextToken;
        $this->withToken($token)->postJson('/api/v1/auth/logout')->assertOk();
        $this->assertDatabaseCount('personal_access_tokens', 0);
    }

    public function test_password_reset_revokes_all_devices(): void
    {
        $user = User::factory()->create();
        $user->createToken('web', ['customer']);
        $user->createToken('native', ['customer']);
        $token = Password::createToken($user);
        $this->postJson('/api/v1/auth/reset-password', ['email' => $user->email, 'token' => $token, 'password' => 'UpdatedPassword123!', 'password_confirmation' => 'UpdatedPassword123!'])->assertOk();
        $this->assertDatabaseCount('personal_access_tokens', 0);
        $this->assertTrue(Hash::check('UpdatedPassword123!', $user->fresh()->password));
    }
}
