import Link from "next/link";
import { redirect } from "next/navigation";
import { identity } from "@/lib/session";
import { ShopIcon } from "@/components/home/icon";
import styles from "./overview.module.css";
export const metadata = { title: "My account" };
const primary = [
  {
    title: "Your orders",
    text: "Follow your purchases, view order details, and get help with an order.",
    href: "/account/orders",
    icon: "cart",
    action: "View orders",
  },
  {
    title: "Digital library",
    text: "Your purchased digital editions, ready for your next reading moment.",
    href: "/account/library",
    icon: "book",
    action: "Open library",
  },
  {
    title: "Your wishlist",
    text: "Keep the books you love close. Your next favorite might be waiting here.",
    href: "/account/wishlist",
    icon: "heart",
    action: "View wishlist",
  },
];
const settings = [
  [
    "Personal details",
    "Manage your name and account information.",
    "/account/profile",
    "user",
  ],
  [
    "Address book",
    "Manage the addresses for your book deliveries.",
    "/account/addresses",
    "truck",
  ],
  [
    "Notifications",
    "Stay up to date with your account and purchases.",
    "/account/notifications",
    "mail",
  ],
  [
    "Security & sign in",
    "Manage account security and verification.",
    "/account/settings",
    "shield",
  ],
  [
    "Email preferences",
    "Choose the book news you would like to receive.",
    "/account/marketing-preferences",
    "leaf",
  ],
  [
    "Help & support",
    "Ask a question or follow up on a support request.",
    "/account/support",
    "book",
  ],
];
export default async function AccountOverview() {
  const me = await identity();
  if (!me) redirect("/login");
  const name = me.user.name.split(" ")[0];
  return (
    <main className={styles.page}>
      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <Link href="/">Home</Link>
        <span>/</span>
        <span>My account</span>
      </nav>
      <section className={styles.hero}>
        <div>
          <span className={styles.eyebrow}>YOUR CORNER OF THE BOOKSTORE</span>
          <h1>Welcome back, {name}.</h1>
          <p>
            Your stories, your discoveries, your next chapter. All in one place.
          </p>
          <Link href="/books">
            Find your next read <ShopIcon name="arrow" size={17} />
          </Link>
        </div>
        <div className={styles.heroArt} aria-hidden="true">
          <ShopIcon name="book" size={100} />
          <span>
            A little space
            <br />
            for your stories.
          </span>
        </div>
      </section>
      <div className={styles.sectionHeading}>
        <h2>Your reading journey</h2>
        <span>Pick up where you left off.</span>
      </div>
      <div className={styles.primaryGrid}>
        {primary.map((item) => (
          <Link href={item.href} className={styles.primaryCard} key={item.href}>
            <span className={styles.icon}>
              <ShopIcon name={item.icon} size={25} />
            </span>
            <h3>{item.title}</h3>
            <p>{item.text}</p>
            <span className={styles.cardAction}>
              {item.action}
              <ShopIcon name="arrow" size={17} />
            </span>
          </Link>
        ))}
      </div>
      <div className={styles.lower}>
        <section>
          <div className={styles.sectionHeading}>
            <h2>Make yourself at home</h2>
          </div>
          <div className={styles.settingsGrid}>
            {settings.map(([title, text, href, icon]) => (
              <Link href={href} key={href} className={styles.setting}>
                <span className={styles.smallIcon}>
                  <ShopIcon name={icon} size={21} />
                </span>
                <div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
                <ShopIcon name="arrow" size={17} />
              </Link>
            ))}
          </div>
        </section>
        <aside className={styles.accountCard}>
          <span className={styles.avatar}>
            {me.user.name.slice(0, 1).toUpperCase()}
          </span>
          <h2>{me.user.name}</h2>
          <p className={styles.email}>{me.user.email}</p>
          <span className={styles.verification}>
            <ShopIcon name="shield" size={16} />
            {me.user.email_verified_at
              ? "Email verified"
              : "Email verification pending"}
          </span>
          <div className={styles.accountDivider} />
          <p>A secure home for your books, purchases, and personal details.</p>
          <Link href="/account/profile">
            Edit your profile <ShopIcon name="arrow" size={15} />
          </Link>
          <Link href="/account/settings">
            Manage account security <ShopIcon name="arrow" size={15} />
          </Link>
        </aside>
      </div>
    </main>
  );
}
