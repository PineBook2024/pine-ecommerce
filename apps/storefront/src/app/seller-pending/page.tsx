import Link from "next/link";

export default function Page() {
  return (
    <main className="container">
      <h1>Seller access pending</h1>
      <p>
        Seller management requires an approved organization and active
        membership. Pending, rejected or suspended sellers can still use their
        customer account.
      </p>
      <Link href="/apply">View your application status</Link>
    </main>
  );
}
