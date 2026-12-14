import { AnimateInput } from "@/components/ui/animated";
import Link from "next/link";
import type { ReactNode } from "react";
import { ActionForm } from "@/components/forms";
import { ShopIcon } from "@/components/home/icon";
import { DigitalLibrary } from "@/features/fulfillment/views";
import styles from "./account-screens.module.css";
function AccountFrame({
  title,
  description,
  active,
  children,
}: {
  title: string;
  description: string;
  active: "profile" | "library";
  children: ReactNode;
}) {
  return (
    <main className={styles.page}>
      <nav className={styles.breadcrumb} aria-label="Breadcrumb">
        <Link href="/account">My account</Link>
        <span>/</span>
        <span>{active === "profile" ? "Profile" : "Digital library"}</span>
      </nav>
      <header className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>YOUR CORNER OF THE BOOKSTORE</span>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        <span className={styles.headingIcon}>
          <ShopIcon name={active === "profile" ? "user" : "book"} size={34} />
        </span>
      </header>
      <nav className={styles.tabs} aria-label="Account navigation">
        {[
          ["Overview", "/account"],
          ["Orders", "/account/orders"],
          ["Digital library", "/account/library"],
          ["Wishlist", "/account/wishlist"],
          ["Profile", "/account/profile"],
        ].map(([label, href]) => (
          <Link
            key={href}
            href={href}
            aria-current={href === "/account/" + active ? "page" : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
      {children}
    </main>
  );
}
export function ProfileScreen({
  user,
}: {
  user: { name: string; email: string; email_verified_at: string | null };
}) {
  return (
    <AccountFrame
      title="Profile"
      description="A little space for you. Keep your personal information up to date."
      active="profile"
    >
      <div className={styles.profileGrid}>
        <aside className={styles.identity}>
          <span className={styles.avatar}>
            {user.name.slice(0, 1).toUpperCase()}
          </span>
          <h2>{user.name}</h2>
          <p>{user.email}</p>
          <span className={styles.verified}>
            <ShopIcon name="shield" size={15} />
            {user.email_verified_at ? "Email verified" : "Verification pending"}
          </span>
          <div className={styles.identityDivider} />
          <Link href="/account/settings">
            Account security <ShopIcon name="arrow" size={16} />
          </Link>
          <Link href="/account/marketing-preferences">
            Email preferences <ShopIcon name="arrow" size={16} />
          </Link>
          <Link href="/account/addresses">
            Your addresses <ShopIcon name="arrow" size={16} />
          </Link>
        </aside>
        <div>
          <section className={styles.profileCard}>
            <div className={styles.cardHeading}>
              <span>
                <ShopIcon name="user" size={21} />
              </span>
              <div>
                <h2>Personal information</h2>
                <p>Your name helps us make your experience personal.</p>
              </div>
            </div>
            <div className={styles.profileForm}>
              <ActionForm
                endpoint="account/profile"
                method="PATCH"
                fields={[
                  {
                    name: "name",
                    label: "Full name",
                    required: true,
                    value: user.name,
                  },
                ]}
                label="Save changes"
              />
              <label className={styles.emailField}>
                Email address
                <AnimateInput
                  value={user.email}
                  readOnly
                  type="email"
                  aria-label="Email address"
                  aria-describedby="profile-email-help"
                />
                <span id="profile-email-help">
                  <ShopIcon name="shield" size={14} /> Your sign-in email is
                  protected. Contact support if you need help changing it.
                </span>
              </label>
            </div>
          </section>
          <section className={styles.securityCard}>
            <ShopIcon name="shield" size={28} />
            <div>
              <h2>A secure home for your stories</h2>
              <p>
                Manage verification and two-factor authentication from your
                security settings.
              </p>
            </div>
            <Link href="/account/settings">
              Security settings <ShopIcon name="arrow" size={16} />
            </Link>
          </section>
        </div>
      </div>
    </AccountFrame>
  );
}
export function LibraryScreen({ id }: { id?: number }) {
  return (
    <AccountFrame
      title="My Digital Library"
      description="Your books, wherever you are. Return to your purchased digital editions."
      active="library"
    >
      <div className={styles.libraryBanner}>
        <span>
          <ShopIcon name="book" size={24} /> Your personal bookshelf
        </span>
        <p>
          EPUB, PDF and audiobooks. Access is securely verified for every
          download.
        </p>
        <Link href="/books">
          Find your next read <ShopIcon name="arrow" size={16} />
        </Link>
      </div>
      <div className={styles.library}>
        <DigitalLibrary key={id ?? "library"} id={id} />
      </div>
      <div className={styles.libraryHelp}>
        <ShopIcon name="shield" size={21} />
        <p>
          Need help accessing an edition? Your support team can check your
          purchase and download access.
        </p>
        <Link href="/account/support">
          Get help <ShopIcon name="arrow" size={15} />
        </Link>
      </div>
    </AccountFrame>
  );
}
