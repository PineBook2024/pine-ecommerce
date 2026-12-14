import { CartView } from "@/features/commerce/views";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ currency?: string; market?: string }>;
}) {
  const p = await searchParams;
  return (
    <main className="pine-store-page pine-cart-page pine-container">
      <CartView
        currency={p.currency === "CAD" ? "CAD" : "USD"}
        market={p.market === "CA" ? "CA" : "US"}
      />
    </main>
  );
}
