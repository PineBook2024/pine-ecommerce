<?php

namespace App\Modules\Identity\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Shared\Audit;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password as PasswordRule;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\Http\Middleware\EnsureFrontendRequestsAreStateful;
use Laravel\Sanctum\PersonalAccessToken;
use PragmaRX\Google2FA\Google2FA;

class AuthController extends Controller
{
    public function register(Request $request): array
    {
        $request->merge(['email' => strtolower(trim((string) $request->input('email')))]);
        $data = $request->validate(['name' => 'required|string|max:120', 'email' => 'required|email|max:254|unique:users', 'password' => ['required', 'confirmed', PasswordRule::min(12)->mixedCase()->numbers()], 'channel' => 'sometimes|in:web,native,spa']);
        $user = DB::transaction(function () use ($data) {
            $user = User::create($data);
            $user->assignRole('customer');

            return $user;
        });
        $user->sendEmailVerificationNotification();

        Audit::record('identity.registered', 'user:'.$user->id);

        return $this->issue($request, $user, ['customer']);
    }

    public function login(Request $request): array
    {
        $request->merge(['email' => strtolower(trim((string) $request->input('email')))]);
        $data = $request->validate(['email' => 'required|email', 'password' => 'required|string', 'otp' => 'nullable|digits:6', 'channel' => 'sometimes|in:web,native,spa']);
        $user = User::whereRaw('lower(email) = ?', [$data['email']])->first();
        if (! $user || ! Hash::check($data['password'], $user->password) || $user->status !== 'active') {
            Audit::record('identity.login_failed', 'identity:unknown');
            throw ValidationException::withMessages(['email' => ['The supplied credentials are invalid.']]);
        }
        $abilities = ['customer'];
        if ($user->two_factor_confirmed_at) {
            if (empty($data['otp']) || ! (new Google2FA)->verifyKey($user->two_factor_secret, $data['otp'], 1)) {
                Audit::record('identity.mfa_failed', 'user:'.$user->id);
                throw ValidationException::withMessages(['otp' => ['Enter your current authenticator code.']]);
            }
            $abilities[] = 'mfa';
        }

        Audit::record('identity.login_succeeded', 'user:'.$user->id);

        return $this->issue($request, $user, $abilities);
    }

    private function issue(Request $request, User $user, array $abilities): array
    {
        if ($request->input('channel') === 'spa') {
            abort_unless(EnsureFrontendRequestsAreStateful::fromFrontend($request) && $request->hasSession(), 422, 'SPA authentication requires an allowed origin and CSRF session.');
            Auth::guard('web')->login($user);
            $request->session()->regenerate();
            $request->session()->put('password_hash_web', $user->password);
            $request->session()->put('mfa_user_id', in_array('mfa', $abilities, true) ? $user->id : null);

            return ['data' => ['user' => $user, 'authenticated' => true]];
        }

        return ['data' => ['user' => $user, 'token' => $user->createToken($request->input('channel', 'web'), $abilities, now()->addHours(12))->plainTextToken]];
    }

    public function verifyCallback(Request $request, string $id, string $hash): RedirectResponse
    {
        abort_unless($request->hasValidSignature(false), 403);
        $user = User::findOrFail($id);
        abort_unless(hash_equals(sha1($user->email), $hash), 403);
        $user->markEmailAsVerified();

        return redirect(rtrim(config('app.frontend_url'), '/').'/login?verified=1');
    }

    public function me(Request $request): array
    {
        abort_unless($request->user()->status === 'active', 403, 'Account is inactive.');

        return ['data' => [
            'email_verified' => $request->user()->hasVerifiedEmail(),
            'user' => $request->user(), 'permissions' => $request->user()->getAllPermissions()->pluck('name'),
            'roles' => $request->user()->getRoleNames(),
            'sellers' => DB::table('sellers')->join('seller_members', 'seller_members.seller_id', '=', 'sellers.id')->where('seller_members.user_id', $request->user()->id)->select('sellers.*', 'seller_members.membership_status')->selectRaw('COALESCE(seller_members.member_role, seller_members.role) as member_role')->get(),
            'mfa_confirmed' => (bool) $request->user()->two_factor_confirmed_at,
        ]];
    }

    public function logout(Request $request): array
    {
        Audit::record('identity.logout', 'user:'.$request->user()->id);
        $token = $request->user()->currentAccessToken();
        if ($token instanceof PersonalAccessToken) {
            $token->delete();
        }
        if ($request->hasSession()) {
            Auth::guard('web')->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return ['data' => ['logged_out' => true]];
    }

    public function forgot(Request $request): array
    {
        $request->validate(['email' => 'required|email']);
        Password::sendResetLink(['email' => strtolower(trim($request->email))]);

        return ['data' => ['message' => 'If this account exists, a reset link has been sent.']];
    }

    public function reset(Request $request): array
    {
        $request->validate(['email' => 'required|email', 'token' => 'required|string', 'password' => ['required', 'confirmed', PasswordRule::min(12)->mixedCase()->numbers()]]);
        $status = Password::reset($request->only('email', 'password', 'password_confirmation', 'token'), function (User $user, string $password) {
            $user->forceFill(['password' => $password, 'remember_token' => Str::random(60)])->save();
            DB::table('sessions')->where('user_id', $user->id)->delete();
            $user->tokens()->delete();
        });
        abort_unless($status === Password::PasswordReset, 422, 'Invalid or expired reset token.');

        return ['data' => ['message' => 'Password reset. Please sign in.']];
    }

    public function verify(Request $request): array
    {
        $request->validate(['id' => 'required|integer', 'hash' => 'required|string']);
        abort_unless($request->hasValidSignature() && (int) $request->id === $request->user()->id && hash_equals(sha1($request->user()->email), $request->hash), 403);
        $request->user()->markEmailAsVerified();

        return ['data' => ['verified' => true]];
    }

    public function resend(Request $request): array
    {
        if (! $request->user()->hasVerifiedEmail()) {
            $request->user()->sendEmailVerificationNotification();
        }

        return ['data' => ['message' => 'Verification email sent.']];
    }

    public function twoFactor(Request $request): array
    {
        $request->validate(['password' => 'required|string', 'otp' => 'nullable|digits:6']);
        abort_unless(Hash::check($request->password, $request->user()->password), 403, 'Reauthentication required.');
        $user = $request->user();
        abort_if($user->two_factor_confirmed_at, 409, 'Two-factor authentication is already configured.');
        $totp = new Google2FA;
        if (! $request->otp) {
            $user->forceFill(['two_factor_secret' => $totp->generateSecretKey()])->save();

            return ['data' => ['secret' => $user->two_factor_secret, 'uri' => $totp->getQRCodeUrl('Book Marketplace', $user->email, $user->two_factor_secret)]];
        }
        abort_unless($user->two_factor_secret && $totp->verifyKey($user->two_factor_secret, $request->otp, 1), 422, 'Invalid authenticator code.');
        $user->forceFill(['two_factor_confirmed_at' => now()])->save();
        $user->tokens()->delete();
        if ($request->hasSession()) {
            Auth::guard('web')->logout();
            $request->session()->invalidate();
        }
        Audit::record('identity.mfa_enabled', 'user:'.$user->id);

        return ['data' => ['message' => 'Two-factor authentication enabled. Sign in again.']];
    }
}
