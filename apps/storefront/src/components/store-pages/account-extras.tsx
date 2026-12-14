import Link from "next/link";
import type { ReactNode } from "react";
import { records } from "@books/api-client";
import { ActionButton, ActionForm } from "@/components/forms";
import { MarketingPreferences } from "@/components/marketing-preferences";
import { Notifications } from "@/components/notifications";
import { TwoFactor } from "@/components/two-factor";
import { ShopIcon } from "@/components/home/icon";
import { SavedBooks } from "./saved-books";
import styles from "./account-extras.module.css";

const sections = {
  settings: [
    "Account settings",
    "A little peace of mind. Keep your account safe and your sign-in secure.",
    "shield",
  ],
  wishlist: [
    "Your wishlist",
    "Stories worth coming back to. Keep your next great read close.",
    "heart",
  ],
  "marketing-preferences": [
    "Email preferences",
    "A little inspiration, on your terms. Choose what lands in your inbox.",
    "mail",
  ],
  notifications: [
    "Notifications",
    "Your bookstore updates, thoughtfully gathered in one place.",
    "book",
  ],
  addresses: [
    "Your addresses",
    "A home for your next chapter. Save your delivery details for future orders.",
    "truck",
  ],
} as const;
export type ExtraSection = keyof typeof sections;
export function isExtraSection(value: string): value is ExtraSection {
  return Object.hasOwn(sections, value);
}
function CardHeading({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.cardHeading}>
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  );
}
export function AccountExtras({
  section,
  value,
  error,
  user,
  mfa,
}: {
  section: ExtraSection;
  value?: unknown;
  error?: string;
  user: { name: string; email: string; email_verified_at: string | null };
  mfa: boolean;
}) {
  const [title, description, icon] = sections[section];
  const rows = records(value);
  return (
    <main className={styles.page}>
      <nav className={styles.breadcrumb} aria-label="Breadcrumb">
        <Link href="/account">My account</Link>
        <span>/</span>
        <span>{title}</span>
      </nav>
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}>YOUR CORNER OF THE BOOKSTORE</span>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        <span className={styles.headerIcon}>
          <ShopIcon name={icon} size={32} />
        </span>
      </header>
      <div className={styles.layout}>
        <aside className={styles.sidebar}>
          <div className={styles.identity}>
            <span>{user.name.slice(0, 1).toUpperCase()}</span>
            <div>
              <strong>{user.name}</strong>
              <small>Your Pine account</small>
            </div>
          </div>
          <nav aria-label="Account navigation">
            {[
              ["Overview", "/account"],
              ["Orders", "/account/orders"],
              ["Digital library", "/account/library"],
              ["Wishlist", "/account/wishlist"],
              ["Profile", "/account/profile"],
              ["Addresses", "/account/addresses"],
              ["Notifications", "/account/notifications"],
              ["Email preferences", "/account/marketing-preferences"],
              ["Account settings", "/account/settings"],
            ].map(([label, href]) => (
              <Link
                key={href}
                href={href}
                aria-current={
                  href === `/account/${section}` ? "page" : undefined
                }
              >
                {label}
                <ShopIcon name="arrow" size={14} />
              </Link>
            ))}
          </nav>
          <div className={styles.sidebarHelp}>
            <ShopIcon name="book" size={25} />
            <p>Every chapter starts with a little curiosity.</p>
            <Link href="/books">
              Explore the bookshop <ShopIcon name="arrow" size={14} />
            </Link>
          </div>
        </aside>
        <div className={styles.content}>
          {error ? (
            <div className={styles.error} role="alert">
              {error} <Link href={`/account/${section}`}>Try again</Link>
            </div>
          ) : null}
          {section === "settings" ? (
            <>
              <section className={styles.card}>
                <CardHeading title="Sign-in & verification">
                  Your account details and email verification status.
                </CardHeading>
                <div className={styles.accountRow}>
                  <div>
                    <small>Sign-in email</small>
                    <strong>{user.email}</strong>
                  </div>
                  <span className={styles.badge}>
                    {user.email_verified_at
                      ? "Email verified"
                      : "Verification pending"}
                  </span>
                </div>
                <div className={styles.actions}>
                  <Link href="/account/profile">
                    Edit your profile <ShopIcon name="arrow" size={15} />
                  </Link>
                  {!user.email_verified_at ? (
                    <ActionButton
                      endpoint="auth/resend-verification"
                      label="Resend verification email"
                    />
                  ) : null}
                </div>
              </section>
              <section className={`${styles.card} ${styles.authenticator}`}>
                <CardHeading title="Two-factor authentication">
                  Add another layer of protection with an authenticator app.
                </CardHeading>
                <p className={styles.notice}>
                  <ShopIcon name="shield" size={19} />
                  {mfa
                    ? "Two-factor authentication is enabled for this account."
                    : "Protect your account with a one-time sign-in code."}
                </p>
                {!mfa ? <TwoFactor /> : null}
              </section>
              <section className={`${styles.card} ${styles.signout}`}>
                <div>
                  <h2>Ready to step away?</h2>
                  <p>Sign out securely, especially on a shared device.</p>
                </div>
                <ActionForm
                  endpoint="auth/logout"
                  fields={[]}
                  label="Sign out"
                  redirectTo="/login"
                />
              </section>
            </>
          ) : null}
          {section === "addresses" ? (
            <>
              <div className={styles.sectionTitle}>
                <h2>Saved addresses</h2>
                <span>{rows.length} saved</span>
              </div>
              {rows.length ? (
                <div className={styles.addressGrid}>
                  {rows.map((row) => (
                    <article
                      className={styles.addressCard}
                      key={String(row.id)}
                    >
                      <span className={styles.smallIcon}>
                        <ShopIcon name="truck" size={22} />
                      </span>
                      <h3>{String(row.recipient)}</h3>
                      <address>
                        {String(row.line1)}
                        {row.line2 ? (
                          <>
                            <br />
                            {String(row.line2)}
                          </>
                        ) : null}
                        <br />
                        {String(row.city)}, {String(row.region)}{" "}
                        {String(row.postal_code)}
                        <br />
                        {row.country === "CA"
                          ? "Canada"
                          : row.country === "US"
                            ? "United States"
                            : String(row.country)}
                      </address>
                    </article>
                  ))}
                </div>
              ) : !error ? (
                <div className={styles.empty}>
                  <ShopIcon name="truck" size={36} />
                  <h2>Your next chapter has a destination</h2>
                  <p>
                    No saved addresses yet. Add your first delivery address
                    below.
                  </p>
                </div>
              ) : null}
              <section className={`${styles.card} ${styles.addressForm}`}>
                <CardHeading title="Add a new address">
                  Save a delivery address in the United States or Canada.
                </CardHeading>
                <ActionForm
                  endpoint="account/addresses"
                  label="Save address"
                  fields={[
                    {
                      name: "recipient",
                      label: "Recipient name",
                      required: true,
                    },
                    {
                      name: "country",
                      label: "Country",
                      options: ["US", "CA"],
                      required: true,
                    },
                    { name: "line1", label: "Street address", required: true },
                    {
                      name: "line2",
                      label: "Apartment, suite, etc. (optional)",
                    },
                    { name: "city", label: "City", required: true },
                    {
                      name: "region",
                      label: "State / province",
                      required: true,
                    },
                    {
                      name: "postal_code",
                      label: "ZIP / postal code",
                      required: true,
                    },
                  ]}
                />
              </section>
            </>
          ) : null}
          {section === "wishlist" && !error ? (
            <SavedBooks
              books={rows.map((row) => ({
                id: Number(row.id),
                title: String(row.title),
                slug: String(row.slug),
              }))}
            />
          ) : null}
          {section === "notifications" ? (
            <>
              <section className={styles.card}>
                <CardHeading title="Your latest updates">
                  Order news, account activity and important service messages.
                </CardHeading>
                <div className={styles.notificationSummary}>
                  <span className={styles.badge}>
                    {rows.filter((row) => !row.read_at).length} unread on this
                    page
                  </span>
                  <Link href="/account/marketing-preferences">
                    Manage email preferences <ShopIcon name="arrow" size={14} />
                  </Link>
                </div>
              </section>
              {!error ? (
                <div className={styles.notifications}>
                  {rows.length ? (
                    <Notifications value={value} />
                  ) : (
                    <div className={styles.empty}>
                      <ShopIcon name="book" size={37} />
                      <h2>You’re all caught up</h2>
                      <p>New account and order updates will appear here.</p>
                      <Link href="/account/orders">
                        View your orders <ShopIcon name="arrow" size={15} />
                      </Link>
                    </div>
                  )}
                </div>
              ) : null}
            </>
          ) : null}
          {section === "marketing-preferences" ? (
            <>
              <div className={styles.inboxBanner}>
                <ShopIcon name="mail" size={33} />
                <div>
                  <h2>A little inspiration in your inbox</h2>
                  <p>
                    New stories, thoughtful recommendations and bookstore
                    offers.
                  </p>
                </div>
              </div>
              <div className={`${styles.card} ${styles.preferences}`}>
                <MarketingPreferences />
              </div>
              <section className={styles.privacy}>
                <ShopIcon name="shield" size={23} />
                <div>
                  <h2>Your choices stay yours</h2>
                  <p>
                    You can change your preference at any time. Essential order
                    and security messages will still reach you.
                  </p>
                  <Link href="/policies/privacy">
                    Read our privacy policy <ShopIcon name="arrow" size={14} />
                  </Link>
                </div>
              </section>
            </>
          ) : null}
        </div>
      </div>
    </main>
  );
}
