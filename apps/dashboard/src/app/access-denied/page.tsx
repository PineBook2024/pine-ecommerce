import Link from "next/link";

export default function Page() {
  return (
    <main className="container">
      <h1>Access restricted</h1>
      <p>Your account does not have permission to enter this area.</p>
      <Link href="/login">Sign in with another account</Link>
    </main>
  );
}
