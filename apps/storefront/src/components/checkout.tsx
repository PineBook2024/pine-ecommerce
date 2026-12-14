"use client";
import { CheckoutView } from "@/features/commerce/views";
export function Checkout({ currency }: { currency: "USD" | "CAD" }) {
  return (
    <CheckoutView
      currency={currency}
      market={currency === "CAD" ? "CA" : "US"}
    />
  );
}
