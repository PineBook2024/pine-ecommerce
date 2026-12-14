import Link from "next/link";
export default function Contact() {
  return (
    <main className="container">
      <h1>We’re here to help.</h1>
      <p>
        <Link href="/account/support">
          Sign in to send a support request and follow your conversation.
        </Link>
      </p>
    </main>
  );
}
