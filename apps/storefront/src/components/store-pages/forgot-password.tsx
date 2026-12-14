"use client";
import { AnimateButton, AnimateInput } from "@/components/ui/animated";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { request, ApiError } from "@books/api-client";
import { ShopIcon } from "../home/icon";
export function ForgotPasswordForm() {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const email = String(
      new FormData(event.currentTarget).get("email") ?? "",
    ).trim();
    try {
      await request("/api", "auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      setSent(true);
    } catch (failure) {
      setError(
        failure instanceof ApiError
          ? [failure.message, ...Object.values(failure.fields).flat()].join(" ")
          : "Unable to connect. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return sent ? (
    <div className="pine-reset-success" role="status">
      <span>
        <ShopIcon name="mail" size={27} />
      </span>
      <h2>Check your inbox</h2>
      <p>
        If an account matches that email address, you will receive a link to
        reset your password. Check your spam folder too.
      </p>
      <AnimateButton type="button" onClick={() => setSent(false)}>
        Try another email
      </AnimateButton>
      <Link href="/login">
        Back to sign in <ShopIcon name="arrow" size={16} />
      </Link>
    </div>
  ) : (
    <form
      className="form pine-reset-form"
      method="post"
      onSubmit={submit}
      aria-busy={busy}
    >
      <label htmlFor="pine-reset-email">
        Email address
        <AnimateInput
          id="pine-reset-email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          required
          maxLength={254}
          disabled={busy}
        />
      </label>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <AnimateButton disabled={busy} type="submit">
        {busy ? "Sending reset link..." : "Send reset link"}
        <ShopIcon name="arrow" size={18} />
      </AnimateButton>
      <p className="pine-reset-help">
        <ShopIcon name="shield" size={17} /> Your password and account details
        stay private.
      </p>
    </form>
  );
}
