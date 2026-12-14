"use client";
import { AnimateButton } from "@/components/ui/animated";

import { useState } from "react";
import { request, type Edition, ApiError } from "@books/api-client";
import { ShopIcon } from "./icon";
import { notify } from "./toast";
export function QuickAdd({
  edition,
  title,
}: {
  edition?: Edition;
  title: string;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <>
      <AnimateButton
        className="pine-add"
        disabled={busy || !edition || edition.amount === null}
        aria-label={`Add ${title} to cart`}
        onClick={async () => {
          if (!edition) return;
          setBusy(true);
          try {
            await request("/api", "cart/items", {
              method: "POST",
              body: JSON.stringify({
                sku_id: edition.sku_id,
                quantity: 1,
                currency: edition.currency,
                market: edition.pricing?.market ?? "US",
              }),
            });
            window.dispatchEvent(new Event("pine:cart-updated"));
            window.dispatchEvent(
              new CustomEvent("pine:cart-open", {
                detail: {
                  currency: edition.currency,
                  market: edition.pricing?.market ?? "US",
                },
              }),
            );
            notify({
              message: `${title} added to your cart.`,
              kind: "success",
            });
          } catch (e) {
            notify({
              message:
                e instanceof ApiError || e instanceof Error
                  ? e.message
                  : "Unable to add this edition.",
              kind: "error",
            });
          } finally {
            setBusy(false);
          }
        }}
      >
        <ShopIcon name="cart" size={13} />
        {busy ? "Adding…" : "Add to Cart"}
        <ShopIcon name="arrow" size={14} />
      </AnimateButton>
    </>
  );
}
