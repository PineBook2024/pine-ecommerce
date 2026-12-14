import Image from "next/image";
import Link from "next/link";
import { ShopIcon } from "@/components/home/icon";
import { ForgotPasswordForm } from "@/components/store-pages/forgot-password";
export const metadata = { title: "Forgot password" };
export default function Forgot() {
  return (
    <main className="pine-auth-page pine-forgot-page pine-container">
      <nav className="pine-breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span>/</span>
        <Link href="/login">Sign in</Link>
        <span>/</span>
        <span>Forgot password</span>
      </nav>
      <div className="pine-auth-card">
        <section className="pine-auth-story">
          <Image
            src="/home/reading-room.webp"
            alt="A peaceful reading nook with books and a warm cup of coffee"
            fill
            sizes="(max-width: 760px) 100vw, 50vw"
            priority
          />
          <div className="pine-auth-shade" />
          <Link href="/" className="pine-auth-brand">
            <span className="pine-logo-mark">
              <Image
                src="/brand/pine-book-logo.webp"
                alt=""
                width={240}
                height={105}
              />
            </span>
            <span>
              Pine Book Publishing<small>GOOD BOOKS. BRIGHTER DAYS.</small>
            </span>
          </Link>
          <div className="pine-auth-story-copy">
            <span className="pine-page-eyebrow">
              EVERY CHAPTER HAS A WAY BACK
            </span>
            <h2>
              Let’s get you
              <br />
              back to your story.
            </h2>
            <p>
              A forgotten password is just a small pause. Your reading journey
              is still waiting for you.
            </p>
            <div className="pine-auth-benefits">
              <span>
                <ShopIcon name="mail" size={19} /> A reset link, straight to
                your inbox
              </span>
              <span>
                <ShopIcon name="shield" size={19} /> A secure way back to your
                account
              </span>
            </div>
          </div>
          <span className="pine-auth-story-caption">
            Good books. A fresh start. Brighter days.
          </span>
        </section>
        <section className="pine-auth-form-panel">
          <span className="pine-reset-icon">
            <ShopIcon name="shield" size={28} />
          </span>
          <span className="pine-page-eyebrow">A FRESH START</span>
          <h1>Forgot your password?</h1>
          <p className="pine-page-muted">
            No worries. Enter the email address linked to your account and we’ll
            help you reset your password.
          </p>
          <ForgotPasswordForm />
          <div className="pine-auth-divider">
            <span>Remember your password?</span>
          </div>
          <p className="pine-auth-switch">
            <Link href="/login">
              Back to sign in <ShopIcon name="arrow" size={15} />
            </Link>
          </p>
          <p className="pine-auth-policy">
            Need a hand? <Link href="/contact">Contact support</Link> ·{" "}
            <Link href="/policies/privacy">Privacy policy</Link>
          </p>
        </section>
      </div>
    </main>
  );
}
