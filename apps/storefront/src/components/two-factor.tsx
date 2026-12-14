"use client";
import { AnimateButton, AnimateInput } from "@/components/ui/animated";
import { useState } from "react";
import { request } from "@books/api-client";
import { useRouter } from "next/navigation";
export function TwoFactor() {
  const [secret, setSecret] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <form
      method="post"
      className="form panel"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMessage("");
        const f = new FormData(e.currentTarget);
        try {
          const data = await request<{ data: { secret?: string } }>(
            "/api",
            "auth/two-factor",
            {
              method: "POST",
              body: JSON.stringify({
                password: f.get("password"),
                ...(secret ? { otp: f.get("otp") } : {}),
              }),
            },
          );
          if (data.data.secret) {
            setSecret(data.data.secret);
          } else {
            router.push("/login");
            router.refresh();
          }
        } catch (e) {
          setMessage(
            e instanceof Error ? e.message : "Unable to set up authenticator.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>Authenticator setup</h2>
      <label>
        Current password
        <AnimateInput name="password" type="password" required />
      </label>
      {secret ? (
        <>
          <p>Add this setup key to your authenticator app:</p>
          <code style={{ overflowWrap: "anywhere" }}>{secret}</code>
          <label>
            Six-digit authenticator code
            <AnimateInput
              name="otp"
              inputMode="numeric"
              required
              pattern="[0-9]{6}"
            />
          </label>
        </>
      ) : null}
      <AnimateButton disabled={busy}>
        {secret ? "Confirm authenticator" : "Generate setup key"}
      </AnimateButton>
      <p role="alert">{message}</p>
    </form>
  );
}
