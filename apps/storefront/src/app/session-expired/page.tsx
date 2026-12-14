import Link from "next/link";

export default function Page() {
  return (
    <main className="container">
      <h1>Session expired</h1>
      <p>Your session is no longer valid. Sign in again to continue.</p>
      <Link href="/login">Sign in again</Link>
    </main>
  );
}
