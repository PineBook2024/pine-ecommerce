"use client";
import { AnimateLink } from "@/components/ui/animated";

import { AnimateButton } from "@/components/ui/animated";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { displayMoney, type CommerceCart } from "@books/api-client";
import { Drawer } from "@animate-ui/react/primitives/base-ui/drawer";
import { ShopIcon } from "./icon";

export function CartDrawer({ count }: { count: number }) {
  const [opened, setOpened] = useState(false);
  const requestId = useRef(0);
  const returnFocus = useRef<HTMLElement | null>(null);
  const [cart, setCart] = useState<CommerceCart | null>(null);
  const [error, setError] = useState(false);
  const [currency, setCurrency] = useState<"USD" | "CAD">("USD");
  const [market, setMarket] = useState("US");
  const open = useCallback(
    async (selection?: { currency?: string; market?: string }) => {
      const params = new URLSearchParams(window.location.search);
      const selected =
        (selection?.currency ?? params.get("currency")) === "CAD"
          ? "CAD"
          : "USD";
      const territory =
        selection?.market === "CA" || (!selection?.market && selected === "CAD")
          ? "CA"
          : "US";
      setCurrency(selected);
      setMarket(territory);
      setCart(null);
      setError(false);
      returnFocus.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      const load = ++requestId.current;
      setOpened(true);
      try {
        const response = await fetch(
          `/api/cart?currency=${selected}&market=${territory}`,
          { cache: "no-store" },
        );
        if (!response.ok) throw new Error("Cart unavailable");
        const result = await response.json();
        if (load === requestId.current) setCart(result.data);
      } catch {
        if (load === requestId.current) setError(true);
      }
    },
    [],
  );
  useEffect(() => {
    const show = (event: Event) => {
      void open(
        (event as CustomEvent<{ currency?: string; market?: string }>).detail,
      );
    };
    window.addEventListener("pine:cart-open", show);
    return () => window.removeEventListener("pine:cart-open", show);
  }, [open]);
  const close = () => {
    requestId.current++;
    setOpened(false);
  };
  return (
    <Drawer.Root
      swipeDirection="right"
      open={opened}
      onOpenChange={(value) => {
        if (!value) close();
      }}
    >
      <Link
        href="/cart"
        className="pine-cart-link"
        aria-label="Book bag"
        aria-haspopup="dialog"
        onClick={(event) => {
          event.preventDefault();
          void open();
        }}
      >
        <ShopIcon name="cart" size={22} />
        <span className="pine-cart-count" aria-label={`${count} items in cart`}>
          {count}
        </span>
        <span className="pine-sr-only">Book bag</span>
      </Link>
      <Drawer.Portal>
        <Drawer.Backdrop className="pine-motion-overlay pine-cart-overlay" />
        <Drawer.Viewport className="pine-drawer-viewport">
          <Drawer.Popup
            data-side="right"
            data-pine-ui="sheet"
            className="pine-cart-drawer"
            aria-labelledby="pine-drawer-title"
            finalFocus={returnFocus}
          >
            <Drawer.Description className="pine-sr-only">
              Review the books in your bag before checkout.
            </Drawer.Description>
            <div className="pine-drawer-panel">
              <header>
                <div>
                  <Drawer.Title id="pine-drawer-title">
                    Your book bag
                  </Drawer.Title>
                  <p className="pine-drawer-intro">
                    Review your books before checkout.
                  </p>
                </div>
                <AnimateButton
                  type="button"
                  onClick={close}
                  aria-label="Close book bag"
                >
                  ×
                </AnimateButton>
              </header>
              <div className="pine-drawer-items" aria-live="polite">
                {error ? (
                  <div className="pine-drawer-empty">
                    <ShopIcon name="cart" size={36} />
                    <p>Your bag could not be loaded.</p>
                    <AnimateButton onClick={() => void open()}>
                      Try again
                    </AnimateButton>
                  </div>
                ) : !cart ? (
                  <div className="pine-drawer-empty" role="status">
                    <span className="pine-drawer-spinner" />
                    <span className="pine-sr-only">Loading book bag</span>
                  </div>
                ) : cart.items.length ? (
                  cart.items.map((item) => (
                    <article key={item.id}>
                      <Link
                        className="pine-drawer-cover"
                        href={`/books/${item.slug}?currency=${currency}&territory=${market}`}
                        onClick={close}
                      >
                        <ShopIcon name="book" size={26} />
                        <small>{item.edition_format.toUpperCase()}</small>
                      </Link>
                      <div>
                        <Link
                          href={`/books/${item.slug}?currency=${currency}&territory=${market}`}
                          onClick={close}
                        >
                          <h3>{item.title}</h3>
                        </Link>
                        <p>
                          {item.edition_format.toUpperCase()} · Quantity{" "}
                          {item.quantity}
                        </p>
                        <strong>
                          {displayMoney(item.line_total, currency)}
                        </strong>
                        {!item.available && (
                          <p role="status">Currently unavailable</p>
                        )}
                      </div>
                    </article>
                  ))
                ) : (
                  <div className="pine-drawer-empty">
                    <ShopIcon name="book" size={44} />
                    <h3>A story is waiting for you.</h3>
                    <p>Your book bag is empty. Find something you will love.</p>
                    <Link href="/books" onClick={close}>
                      Explore books <ShopIcon name="arrow" size={17} />
                    </Link>
                  </div>
                )}
              </div>
              <footer>
                <div>
                  <span>Subtotal</span>
                  <strong>
                    {cart ? displayMoney(cart.subtotal, currency) : "—"}
                  </strong>
                </div>
                <p>Shipping and taxes calculated at checkout.</p>
                <AnimateLink
                  className="pine-drawer-view"
                  href={`/cart?currency=${currency}&market=${market}`}
                  onClick={close}
                >
                  View cart <ShopIcon name="arrow" size={19} />
                </AnimateLink>
                <AnimateButton className="pine-drawer-continue" onClick={close}>
                  Continue shopping
                </AnimateButton>
              </footer>
            </div>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
