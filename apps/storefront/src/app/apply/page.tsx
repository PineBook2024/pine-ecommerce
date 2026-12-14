import { ActionForm, ActionButton } from "@/components/forms";
import { identity, api } from "@/lib/session";
import { redirect } from "next/navigation";
import { Records } from "@/components/records";
export default async function Apply() {
  const me = await identity();
  if (!me) redirect("/login");
  const applications = await api<{ data: unknown }>("seller/applications/me");
  return (
    <main className="container">
      <span className="eyebrow">Independent voices belong here</span>
      <h1>Tell us your story.</h1>
      <p>
        Applications require verified email. Identity approval does not
        authorize commercial publishing. Production payment onboarding is
        subject to provider approval.
      </p>
      <Records value={applications.data} />
      {!me.user.email_verified_at ? (
        <div className="notice">
          <p>
            Verify your email before submitting an application. Check your
            inbox, then refresh this page.
          </p>
          <ActionButton
            endpoint="auth/email/verification-notification"
            label="Resend verification email"
          />
        </div>
      ) : null}
      {me.user.email_verified_at &&
      Array.isArray(applications.data) &&
      applications.data.length === 0 ? (
        <ActionForm
          endpoint="seller/applications"
          values={{ agreement_version: "development-v1" }}
          fields={[
            {
              name: "proposed_name",
              label: "Author or publisher name",
              required: true,
            },
            {
              name: "entity_type",
              label: "Seller type",
              options: ["author", "publisher"],
            },
            { name: "country", label: "Country", options: ["US", "CA"] },
          ]}
          label="Submit application"
        />
      ) : null}
    </main>
  );
}
