"use client";
import { AnimateButton, AnimateInput } from "@/components/ui/animated";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { operationsClient, request } from "@books/api-client";
const client = operationsClient(<T,>(path: string, options?: RequestInit) =>
  request<T>("/api", path, options),
);
export function Newsletter({ email }: { email?: string }) {
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  async function subscribe(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!email) {
      setMessage(
        "Sign in or create an account to choose your email preferences.",
      );
      return;
    }
    const data = new FormData(e.currentTarget);
    if (String(data.get("email")).toLowerCase() !== email.toLowerCase()) {
      setMessage("Please use your account email address.");
      return;
    }
    setBusy(true);
    try {
      await client.preference(true);
      setMessage(
        "Your preference for book recommendations and offers has been saved.",
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="pine-footer-newsletter">
      <h2>
        Join the club—exclusive deals, top books, and author updates await.
      </h2>
      <form
        method="post"
        action="/account/marketing-preferences"
        onSubmit={subscribe}
      >
        <label className="pine-sr-only" htmlFor="pine-newsletter-email">
          Your email address
        </label>
        <AnimateInput
          id="pine-newsletter-email"
          name="email"
          type="email"
          placeholder="Email address"
          required
          defaultValue={email ?? ""}
        />
        <AnimateButton disabled={busy} className="pine-footer-solid">
          {busy ? "Saving…" : "Subscribe"}
        </AnimateButton>
      </form>
      <p className="pine-footer-consent">
        Choose to receive book recommendations, new arrivals, and offers from
        Pine Book Publishing in accordance with our{" "}
        <Link href="/policies/terms">Terms of Use</Link> and{" "}
        <Link href="/policies/privacy">Privacy Policy</Link>. You can
        unsubscribe at any time through your email preferences.
      </p>
      {message && (
        <p className="pine-footer-newsletter-message" role="status">
          {message}
          {!email && (
            <>
              {" "}
              <Link href="/login">Sign in</Link> ·{" "}
              <Link href="/register">Create account</Link>
            </>
          )}
        </p>
      )}
    </div>
  );
}
