import { CheckoutView } from "@/features/commerce/views";
import { identity } from "@/lib/session";
import { redirect } from "next/navigation";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ currency?: string; market?: string }>;
}) {
  if (!(await identity())) redirect("/login");
  const p = await searchParams;
  return (
    <main className="container">
      <h1>Review checkout</h1>
      <CheckoutView
        currency={p.currency === "CAD" ? "CAD" : "USD"}
        market={p.market === "CA" ? "CA" : "US"}
      />
    </main>
  );
}
