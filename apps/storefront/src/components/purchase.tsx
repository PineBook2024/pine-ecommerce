"use client";
import { AnimateButton, AnimateInput } from "@/components/ui/animated";
import {
  IconButton,
  IconButtonParticles,
} from "@animate-ui/react/primitives/buttons/icon";
import { useState } from "react";
import { request, type Edition } from "@books/api-client";
import { formatMoney } from "@books/validation";
import { notify } from "./home/toast";
import { ShopIcon } from "./home/icon";
import { DisplayPricing } from "@/features/pricing/display";
import Link from "next/link";
import { useWishlist } from "./home/wishlist";
export function Purchase({
  editions,
  bookId,
}: {
  editions: Edition[];
  bookId: number;
}) {
  const [selected, setSelected] = useState(editions[0]?.sku_id);
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const edition = editions.find((e) => e.sku_id === selected);
  const wishlist = useWishlist();
  const saved = wishlist?.saved.includes(bookId) ?? false;
  const maxQuantity = edition?.fulfillment_method === "digital" ? 1 : 20;
  async function add() {
    if (!edition) return;
    setBusy(true);
    try {
      await request("/api", "cart/items", {
        method: "POST",
        body: JSON.stringify({
          sku_id: selected,
          quantity,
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
      notify({ message: "Book added to your cart.", kind: "success" });
    } catch (error) {
      notify({
        message: error instanceof Error ? error.message : "Unable to add book.",
        kind: "error",
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="pine-purchase-panel">
      {edition?.pricing?.applicable_promotion_ids.length ? (
        <div className="pine-product-offer">
          <ShopIcon name="gift" size={21} /> Promotional pricing available for
          this edition
        </div>
      ) : null}
      <fieldset className="pine-format-picker">
        <legend>Choose your edition</legend>
        <div>
          {editions.map((item) => (
            <label
              key={item.sku_id}
              className={item.sku_id === selected ? "is-selected" : ""}
            >
              <AnimateInput
                type="radio"
                name={"edition-" + bookId}
                value={item.sku_id}
                checked={item.sku_id === selected}
                disabled={busy}
                onChange={() => {
                  setSelected(item.sku_id);
                  setQuantity(1);
                }}
              />
              <strong>
                {item.edition_format === "epub"
                  ? "eBook (EPUB)"
                  : item.edition_format === "pdf"
                    ? "eBook (PDF)"
                    : item.edition_format === "audiobook"
                      ? "Audiobook"
                      : item.edition_format === "hardcover"
                        ? "Hardcover"
                        : "Paperback"}
              </strong>
              <span>
                {item.amount === null
                  ? "Price unavailable"
                  : formatMoney(
                      item.pricing?.display_price ?? item.amount,
                      item.currency,
                    )}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <a className="pine-format-link" href="#edition-information">
        See all formats
      </a>
      <div className="pine-delivery-option">
        <ShopIcon
          name={edition?.fulfillment_method === "digital" ? "book" : "truck"}
          size={22}
        />
        <div>
          <strong>
            {edition?.fulfillment_method === "digital"
              ? "Digital edition"
              : "Ship to me"}
          </strong>
          <p>
            {edition?.fulfillment_method === "digital"
              ? "Available in your digital library after payment verification."
              : "Shipping options and delivery estimates confirmed at checkout."}
          </p>
        </div>
      </div>
      <div className="pine-purchase-actions">
        {maxQuantity === 1 ? (
          <div className="pine-single-copy">
            <ShopIcon name="book" size={17} />
            <span>1 digital copy</span>
          </div>
        ) : (
          <div className="pine-product-quantity">
            <AnimateButton
              type="button"
              aria-label="Decrease quantity"
              disabled={busy || quantity <= 1}
              onClick={() => setQuantity((value) => value - 1)}
            >
              -
            </AnimateButton>
            <AnimateInput
              type="number"
              aria-label="Book quantity"
              min={1}
              max={maxQuantity}
              value={quantity}
              disabled={busy}
              onChange={(event) =>
                setQuantity(
                  Math.min(
                    maxQuantity,
                    Math.max(1, Number(event.target.value) || 1),
                  ),
                )
              }
            />
            <AnimateButton
              type="button"
              aria-label="Increase quantity"
              disabled={busy || quantity >= maxQuantity}
              onClick={() => setQuantity((value) => value + 1)}
            >
              +
            </AnimateButton>
          </div>
        )}
        <AnimateButton
          className="pine-product-add"
          aria-label="Add to book bag"
          disabled={!edition || edition.amount === null || busy}
          onClick={() => void add()}
        >
          <ShopIcon name="cart" size={21} />
          {busy ? "Adding..." : "Add to bag"}
        </AnimateButton>
      </div>
      {maxQuantity === 1 && (
        <p className="pine-quantity-note">
          Digital editions are limited to one copy per purchase.
        </p>
      )}
      <IconButton
        className="pine-product-save"
        disabled={busy}
        aria-pressed={saved}
        onClick={async () => {
          if (!wishlist?.signedIn) {
            notify({
              message: "Sign in to save your favorites.",
              kind: "info",
              action: { label: "Sign in", href: "/login" },
            });
            return;
          }
          setBusy(true);
          try {
            await wishlist.toggle(bookId);
            notify({
              message: saved
                ? "Removed from your wishlist."
                : "Saved to your wishlist.",
              kind: "success",
            });
          } catch (error) {
            notify({
              message:
                error instanceof Error ? error.message : "Unable to save.",
              kind: "error",
            });
          } finally {
            setBusy(false);
          }
        }}
      >
        <ShopIcon
          name="heart"
          size={16}
          fill={saved ? "currentColor" : "none"}
        />{" "}
        {saved ? "Saved to wishlist" : "Save for later"}
        {saved && (
          <IconButtonParticles
            className="pine-wishlist-particles"
            count={6}
            radius={25}
          />
        )}
      </IconButton>
      {edition?.pricing ? (
        <div className="pine-selected-price">
          <DisplayPricing
            key={edition.sku_id + edition.currency}
            initial={edition.pricing}
            compact
          />
        </div>
      ) : null}
      <div className="pine-purchase-note">
        <ShopIcon name="star" size={22} />
        <span>Good books deserve a place on your shelf.</span>
        <Link href="/account/wishlist">Your wishlist</Link>
      </div>
      <div className="pine-purchase-trust">
        <span>
          <ShopIcon name="truck" />
          <small>
            Secure checkout
            <br />
            and easy order tracking
          </small>
        </span>
        <span>
          <ShopIcon name="shield" />
          <small>
            Your information
            <br />
            is protected
          </small>
        </span>
        <span>
          <ShopIcon name="leaf" />
          <small>
            Supporting
            <br />
            independent authors
          </small>
        </span>
      </div>
    </div>
  );
}
export function Download({ id }: { id: number }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <>
      <AnimateButton
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setMessage("");
          try {
            const result = await request<{ data: { url: string } }>(
              "/api",
              "library/" + id + "/download",
              { method: "POST" },
            );
            const url = new URL(result.data.url);
            const response = await fetch(
              "/api/downloads/" + url.pathname.split("/").pop() + url.search,
            );
            if (!response.ok)
              throw new Error(
                "Download unavailable or link expired. Request a new download, or refresh library access.",
              );
            const blob = await response.blob();
            const local = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = local;
            const name =
              response.headers
                .get("content-disposition")
                ?.match(/filename="?([^";]+)/)?.[1] ?? "book";
            a.download = name;
            a.click();
            setTimeout(() => URL.revokeObjectURL(local), 1000);
          } catch (e) {
            setMessage(e instanceof Error ? e.message : "Download failed.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Preparing download…" : "Download"}
      </AnimateButton>
      <p role="status">{message}</p>
    </>
  );
}
