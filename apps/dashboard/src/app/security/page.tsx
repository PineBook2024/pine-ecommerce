import { identity } from "@/lib/session";
import { redirect } from "next/navigation";
import { TwoFactor } from "@/components/two-factor";
import { ActionForm, ActionButton } from "@/components/forms";
export default async function Security() {
  const me = await identity();
  if (!me) redirect("/login");
  return (
    <main className="container">
      <h1>Keep your account secure.</h1>
      <p>
        {me.user.email} ·{" "}
        {me.user.email_verified_at ? "Verified" : "Verification pending"}
      </p>
      {!me.user.email_verified_at ? (
        <ActionButton
          endpoint="auth/resend-verification"
          label="Resend verification email"
        />
      ) : null}
      {me.mfa_confirmed ? (
        <p className="notice">
          Authenticator enabled. Sign in using your authenticator code to access
          privileged actions.
        </p>
      ) : (
        <TwoFactor />
      )}
      <ActionForm
        endpoint="auth/logout"
        fields={[]}
        label="Sign out"
        redirectTo="/login"
      />
    </main>
  );
}
