"use client";
import { AnimateButton, AnimateInput } from "@/components/ui/animated";
import * as Collapsible from "@animate-ui/react/primitives/radix-ui/collapsible";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  request,
  pricingClient,
  displayMoney,
  type DisplayPrice,
} from "@books/api-client";
const pricing = pricingClient(<T,>(path: string, options?: RequestInit) =>
  request<T>("/api", path, options),
);
export function DisplayPricing({
  initial,
  compact = false,
}: {
  initial: DisplayPrice;
  compact?: boolean;
}) {
  const [value, setValue] = useState(initial),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [coupon, setCoupon] = useState("");
  const router = useRouter();
  const version = useRef(initial.price_version);
  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      const next = (
        await pricing.display(initial.sku_id, initial.currency, initial.market)
      ).data;
      setValue(next);
      setNotice("");
      if (version.current !== next.price_version) {
        version.current = next.price_version;
        router.refresh();
      }
    } catch {
      setNotice(
        "Price could not be refreshed. The displayed estimate may be stale.",
      );
      router.refresh();
    } finally {
      setBusy(false);
    }
  }, [initial.sku_id, initial.currency, initial.market, router]);
  useEffect(() => {
    const focus = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", focus);
    const timer = window.setInterval(focus, 30000);
    return () => {
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", focus);
      window.clearInterval(timer);
    };
  }, [refresh]);
  return (
    <section aria-label="Display price" className="stack">
      <p>
        <strong>{displayMoney(value.effective_price, value.currency)}</strong>
      </p>
      {value.applicable_promotion_ids.length ? (
        <p className="badge">
          Promotional price: save{" "}
          {displayMoney(value.discount_amount, value.currency)}
        </p>
      ) : null}
      <Collapsible.Root
        defaultOpen={!compact}
        className="pine-price-disclosure"
      >
        <Collapsible.Trigger
          className={compact ? "pine-motion-price-trigger" : "pine-sr-only"}
        >
          Price details &amp; coupon preview
        </Collapsible.Trigger>
        <Collapsible.Content data-pine-price-content>
          <small>
            Display estimate / version {value.price_version} / updated{" "}
            {new Date(value.priced_at).toISOString()}
          </small>
          <form
            method="post"
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              setBusy(true);
              void pricing
                .preview(
                  initial.sku_id,
                  initial.currency,
                  initial.market,
                  coupon,
                )
                .then((r) => {
                  setValue(r.data);
                  setNotice(
                    r.data.coupon_eligible
                      ? "Eligible display preview. Coupon redemption is not enabled."
                      : "Coupon is not eligible for this preview.",
                  );
                })
                .catch(() =>
                  setNotice("Coupon preview unavailable. Please retry."),
                )
                .finally(() => setBusy(false));
            }}
          >
            <label>
              Coupon preview code
              <AnimateInput
                value={coupon}
                onChange={(e) => setCoupon(e.target.value)}
                maxLength={50}
                placeholder="Enter coupon code"
              />
            </label>
            <AnimateButton disabled={busy}>Preview discount</AnimateButton>
            <AnimateButton
              disabled={busy}
              type="button"
              onClick={() => void refresh()}
            >
              Refresh price
            </AnimateButton>
          </form>
        </Collapsible.Content>
      </Collapsible.Root>
      {notice ? <p role="status">{notice}</p> : null}
    </section>
  );
}
