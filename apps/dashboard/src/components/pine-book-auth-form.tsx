"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ApiError, request } from "@books/api-client";
import { AdminIcon } from "./admin/icon";

const rememberedKey = "pine-book.remembered-email";
function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}
function rememberedEmail() {
  try {
    return localStorage.getItem(rememberedKey) ?? "";
  } catch {
    return "";
  }
}
function serverEmail() {
  return "";
}
function MailIcon() {
  return (
    <svg
      aria-hidden="true"
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="m3 6 9 7 9-7" />
    </svg>
  );
}
function Eye({ visible }: { visible: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {visible ? <path d="m3 3 18 18" /> : null}
    </svg>
  );
}

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const register = mode === "register";
  const router = useRouter();
  const storedEmail = useSyncExternalStore(
    subscribe,
    rememberedEmail,
    serverEmail,
  );
  const [email, setEmail] = useState<string | null>(null);
  const [remember, setRemember] = useState<boolean | null>(null);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmationVisible, setConfirmationVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);
  const ssoDialog = useRef<HTMLDialogElement>(null);
  const otpInput = useRef<HTMLInputElement>(null);
  const emailValue = email ?? (register ? "" : storedEmail);
  const rememberValue = remember ?? (!register && Boolean(storedEmail));
  const showOtp = !register && (Boolean(emailValue.trim()) || mfaRequired);
  return (
    <>
      <form
        method="post"
        className="auth-form"
        aria-busy={busy}
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          setBusy(true);
          setError("");
          const form = new FormData(event.currentTarget);
          const data: Record<string, string> = {
            email: String(form.get("email") ?? ""),
            password: String(form.get("password") ?? ""),
          };
          if (register) {
            data.name = String(form.get("name") ?? "");
            data.password_confirmation = String(
              form.get("password_confirmation") ?? "",
            );
          } else if (form.get("otp")) data.otp = String(form.get("otp"));
          try {
            await request("/api", register ? "auth/register" : "auth/login", {
              method: "POST",
              body: JSON.stringify(data),
            });
            if (!register) {
              try {
                if (rememberValue)
                  localStorage.setItem(rememberedKey, data.email);
                else localStorage.removeItem(rememberedKey);
              } catch {
                /* Storage is optional; authentication must still work. */
              }
            }
            router.push("/");
            router.refresh();
          } catch (failure) {
            if (failure instanceof ApiError) {
              setError(
                [
                  ...new Set([
                    failure.message,
                    ...Object.values(failure.fields).flat(),
                  ]),
                ].join(" "),
              );
              if (failure.fields.otp) {
                setMfaRequired(true);
                otpInput.current?.focus();
              }
            } else setError("Unable to connect. Please try again.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {register ? (
          <div className="auth-field">
            <label htmlFor="auth-name">Full name</label>
            <div className="auth-input">
              <AdminIcon name="user" size={20} />
              <input
                id="auth-name"
                name="name"
                autoComplete="name"
                placeholder="Enter your full name"
                maxLength={120}
                required
              />
            </div>
          </div>
        ) : null}
        <div className="auth-field">
          <label htmlFor="auth-email">Email Address</label>
          <div className="auth-input">
            <MailIcon />
            <input
              id="auth-email"
              aria-label="Email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              required
              maxLength={254}
              value={emailValue}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
        </div>
        <div className="auth-field">
          <label htmlFor="auth-password">Password</label>
          <div className="auth-input">
            <AdminIcon name="lock" size={21} />
            <input
              id="auth-password"
              name="password"
              type={passwordVisible ? "text" : "password"}
              autoComplete={register ? "new-password" : "current-password"}
              placeholder={
                register ? "Create a strong password" : "Enter your password"
              }
              minLength={register ? 12 : undefined}
              required
              aria-describedby={register ? "auth-password-hint" : undefined}
            />
            <button
              type="button"
              className="auth-password-toggle"
              aria-label={passwordVisible ? "Hide password" : "Show password"}
              aria-pressed={passwordVisible}
              onClick={() => setPasswordVisible(!passwordVisible)}
            >
              <Eye visible={passwordVisible} />
            </button>
          </div>
          {register ? (
            <small id="auth-password-hint" className="auth-field-hint">
              At least 12 characters, mixed case and a number.
            </small>
          ) : null}
        </div>
        {register ? (
          <div className="auth-field">
            <label htmlFor="auth-confirm">Confirm password</label>
            <div className="auth-input">
              <AdminIcon name="lock" size={21} />
              <input
                id="auth-confirm"
                name="password_confirmation"
                type={confirmationVisible ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Confirm your password"
                minLength={12}
                required
              />
              <button
                type="button"
                className="auth-password-toggle"
                aria-label={
                  confirmationVisible
                    ? "Hide confirm password"
                    : "Show confirm password"
                }
                aria-pressed={confirmationVisible}
                onClick={() => setConfirmationVisible(!confirmationVisible)}
              >
                <Eye visible={confirmationVisible} />
              </button>
            </div>
          </div>
        ) : null}
        {showOtp ? (
          <div className="auth-field auth-otp">
            <label htmlFor="auth-otp">Authenticator code (if enabled)</label>
            <div className="auth-input">
              <AdminIcon name="shield" size={20} />
              <input
                ref={otpInput}
                id="auth-otp"
                name="otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="6-digit authenticator code"
                pattern="[0-9]{6}"
                minLength={6}
                maxLength={6}
                required={mfaRequired}
              />
            </div>
          </div>
        ) : null}
        {!register ? (
          <div className="auth-options">
            <label
              className="auth-remember"
              title="Remember my email on this device"
            >
              <input
                type="checkbox"
                name="remember_email"
                checked={rememberValue}
                onChange={(event) => setRemember(event.target.checked)}
              />
              <span>Remember me</span>
            </label>
            <Link href="/forgot-password">Forgot Password?</Link>
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="auth-error">
            {error}
          </p>
        ) : null}
        <button type="submit" className="auth-submit" disabled={busy}>
          <span>
            {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
          </span>
          <AdminIcon name="arrow" size={20} />
        </button>
      </form>
      {!register ? (
        <>
          <div className="auth-separator">
            <span />
            or
            <span />
          </div>
          <button
            type="button"
            className="auth-sso"
            onClick={() => ssoDialog.current?.showModal()}
          >
            <AdminIcon name="shield" size={22} />
            <span>Sign in with SSO</span>
            <AdminIcon name="arrow" size={20} />
          </button>
          <dialog ref={ssoDialog} className="auth-sso-dialog">
            <h2>Single sign-on</h2>
            <p>
              SSO is not configured for this marketplace yet. Use your email,
              password and authenticator code to sign in.
            </p>
            <button type="button" onClick={() => ssoDialog.current?.close()}>
              Back to sign in
            </button>
          </dialog>
        </>
      ) : null}
      <p className="auth-account-link">
        {register ? (
          <>
            Already have an account? <Link href="/login">Sign in</Link>
          </>
        ) : (
          <>
            New to Pine Book Publishing?{" "}
            <Link href="/register">Create an account</Link>
          </>
        )}
      </p>
      <p className="auth-access-note">
        {register
          ? "Seller access requires a separate application and approval."
          : "Only authorized administrators can access the admin portal."}
      </p>
    </>
  );
}
