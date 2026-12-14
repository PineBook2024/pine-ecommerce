import Image from "next/image";
import Link from "next/link";
import { ActionForm } from "../forms";
import { ShopIcon } from "../home/icon";
export function StoreAuth({ register = false }: { register?: boolean }) {
  return (
    <main className="pine-auth-page pine-container">
      <nav className="pine-breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span>/</span>
        <span>{register ? "Create account" : "Sign in"}</span>
      </nav>
      <div className="pine-auth-card">
        <section className="pine-auth-story">
          <Image
            src="/brand/auth-image.jpg"
            alt=""
            fill
            sizes="(max-width: 760px) 100vw, 50vw"
            priority
          />
        </section>
        <section className="pine-auth-form-panel">
          <span className="pine-page-eyebrow">YOUR READING JOURNEY</span>
          <h1>{register ? "Make room for more stories." : "Welcome back."}</h1>
          <p className="pine-page-muted">
            {register
              ? "Create your account and find something you’ll love."
              : "Sign in to your little corner of the bookshop."}
          </p>
          <ActionForm
            endpoint={register ? "auth/register" : "auth/login"}
            fields={
              register
                ? [
                    { name: "name", label: "Full name", required: true },
                    {
                      name: "email",
                      label: "Email",
                      type: "email",
                      required: true,
                    },
                    {
                      name: "password",
                      label: "Password",
                      type: "password",
                      required: true,
                    },
                    {
                      name: "password_confirmation",
                      label: "Confirm password",
                      type: "password",
                      required: true,
                    },
                  ]
                : [
                    {
                      name: "email",
                      label: "Email",
                      type: "email",
                      required: true,
                    },
                    {
                      name: "password",
                      label: "Password",
                      type: "password",
                      required: true,
                    },
                    { name: "otp", label: "Authenticator code (if enabled)" },
                  ]
            }
            label={register ? "Create account" : "Sign in"}
            redirectTo="/"
          />
          {register ? (
            <p className="pine-auth-password-note">
              Use at least 12 characters, mixed case and a number.
            </p>
          ) : (
            <Link href="/forgot-password" className="pine-auth-forgot">
              Forgot password?
            </Link>
          )}
          <div className="pine-auth-divider">
            <span>A new chapter awaits</span>
          </div>
          <p className="pine-auth-switch">
            {register
              ? "Already part of our community?"
              : "New to Pine Book Publishing?"}{" "}
            <Link href={register ? "/login" : "/register"}>
              {register ? "Sign in" : "Create an account"}
              <ShopIcon name="arrow" size={14} />
            </Link>
          </p>
          <p className="pine-auth-policy">
            Your account, your reading journey.{" "}
            <Link href="/policies/privacy">Privacy policy</Link>
          </p>
        </section>
      </div>
    </main>
  );
}
