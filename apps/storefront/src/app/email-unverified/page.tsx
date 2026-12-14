import Link from "next/link";
import { ActionButton } from "@/components/forms";
export default function Page() {
  return (
    <main className="container">
      <h1>Verify your email</h1>
      <p>
        Check your inbox and follow the verification link before applying or
        entering a protected seller area.
      </p>
      <ActionButton
        endpoint="auth/email/verification-notification"
        label="Resend verification email"
      />
      <Link href="/account/settings">Account security</Link>
    </main>
  );
}
