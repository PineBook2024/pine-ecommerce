import { ActionForm, ActionButton } from "@/components/forms";
import { identity, api } from "@/lib/session";
import { redirect } from "next/navigation";
import Link from "next/link";
import "./apply.css";
export default async function Apply() {
  const me = await identity();
  if (!me) redirect("/login");
  const applications = await api<{ data: unknown }>("seller/applications/me");
  return (
    <main className="author-apply">
      <div className="pine-container">
        <nav className="apply-breadcrumb" aria-label="Breadcrumb">
          <Link href="/">Home</Link>
          <span>/</span>
          <span>Become an author</span>
        </nav>
        <div className="apply-grid">
          <section className="apply-story">
            <span className="apply-kicker">
              THE NEXT CHAPTER STARTS WITH YOU
            </span>
            <h1>
              Your story.
              <br />A world of <em>readers.</em>
            </h1>
            <p>
              A home for independent authors, passionate publishers, and stories
              waiting to be discovered.
            </p>
            <blockquote>
              Every great book begins with a voice. Let yours be heard.
            </blockquote>
            <span className="apply-story-footer">
              PINE BOOK PUBLISHING · INDEPENDENT VOICES
            </span>
          </section>
          <section className="apply-card" aria-labelledby="apply-title">
            <span className="eyebrow">Independent voices belong here</span>
            <h2 id="apply-title">Let’s get to know you.</h2>
            <p>
              Apply as an author or publisher and take the first step toward
              sharing your books.
            </p>
            <div className="apply-account">
              <strong>{me.user.name}</strong>
              <span>{me.user.email}</span>
              <small>
                {me.user.email_verified_at
                  ? "Email verified ✓"
                  : "Email verification needed"}
              </small>
            </div>
            {Array.isArray(applications.data) && applications.data.length > 0
              ? applications.data.map(
                  (application: {
                    id: number;
                    proposed_name: string;
                    status: string;
                    rejection_reason?: string;
                  }) => (
                    <div
                      className="apply-status"
                      key={application.id}
                      role="status"
                    >
                      <span className="apply-kicker">APPLICATION STATUS</span>
                      <h3>{application.proposed_name}</h3>
                      <span className="apply-badge">
                        {application.status.replaceAll("_", " ")}
                      </span>
                      <p>
                        {application.status === "approved"
                          ? "Your seller workspace is ready. Start adding your books."
                          : application.status === "pending"
                            ? "Your application has been received and is awaiting review. Return here to check its status."
                            : "Review your application status and any feedback below."}
                      </p>
                      {application.rejection_reason ? (
                        <p>{application.rejection_reason}</p>
                      ) : null}
                      {application.status === "approved" ? (
                        <Link href="/seller/dashboard">
                          Open seller workspace →
                        </Link>
                      ) : null}
                    </div>
                  ),
                )
              : null}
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
                    label: "I’m applying as",
                    options: ["author", "publisher"],
                  },
                  { name: "country", label: "Country", options: ["US", "CA"] },
                ]}
                label="Submit application →"
              />
            ) : null}
            <p className="apply-note">
              Currently accepting applications from the United States and
              Canada. Seller approval is the first step; books and publishing
              rights are reviewed separately.
            </p>
          </section>
        </div>
        <section className="apply-next" aria-labelledby="apply-next-title">
          <span className="apply-kicker">A SIMPLE START</span>
          <h2 id="apply-next-title">From your desk to their bookshelf.</h2>
          <ol>
            {[
              [
                "Introduce yourself",
                "Apply with your author or publisher name and country.",
              ],
              [
                "Get approved",
                "Our team reviews your application and opens your seller workspace.",
              ],
              [
                "Share your books",
                "Add your titles, upload files, and submit your books for review.",
              ],
            ].map(([title, description], index) => (
              <li key={title}>
                <span>0{index + 1}</span>
                <div>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </main>
  );
}
