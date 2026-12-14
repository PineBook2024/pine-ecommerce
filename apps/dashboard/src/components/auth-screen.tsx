import Image from "next/image";
import Link from "next/link";
import { AuthForm } from "./pine-book-auth-form";

export function AuthBrand() {
  return (
    <Link
      href="/login"
      className="auth-brand"
      aria-label="Pine Book Publishing"
    >
      <Image
        src="/brand/pine-book-logo.webp"
        alt="Pine Book Publishing"
        width={172}
        height={75}
        priority
      />
    </Link>
  );
}

export function AuthScreen({ mode }: { mode: "login" | "register" }) {
  const register = mode === "register";
  return (
    <main
      className={`pine-book-auth ${register ? "auth-register" : "auth-login"}`}
    >
      <div className="auth-card">
        <section className="auth-story" aria-label="Pine Book Publishing">
          <Image
            className="auth-story-photo"
            src="/auth/auth-img.jpg"
            alt=""
            fill
            priority
            sizes="(max-width: 750px) 100vw, 50vw"
          />
          <div className="auth-story-brand">
            <AuthBrand />
          </div>
        </section>
        <section className="auth-entry" aria-labelledby="auth-title">
          <Link href="/" className="auth-home">
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m14 7-5 5 5 5" />
            </svg>
            Home
          </Link>
          <div className="auth-entry-body">
            <div className="auth-entry-intro">
              <h1 id="auth-title">
                {register ? "Create your account" : "Sign in to your account"}
              </h1>
              <p>
                {register
                  ? "Join Pine Book Publishing and start your next chapter."
                  : "Welcome back to Pine Book Publishing."}
              </p>
            </div>
            <AuthForm key={mode} mode={mode} />
          </div>
        </section>
      </div>
    </main>
  );
}
