"use client";
import { AnimateLink } from "@/components/ui/animated";

import {
  AnimateButton,
  AnimateInput,
  AnimateTextarea,
  AnimateSelect,
} from "@/components/ui/animated";
import { OrderDelivery } from "@/features/fulfillment/views";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import Image from "next/image";
import { ShopIcon } from "@/components/home/icon";
import { notify } from "@/components/home/toast";
import {
  request,
  ApiError,
  commerceClient,
  displayMoney,
  type CommerceCart,
  type CommerceQuote,
  type CommerceSession,
  type CommerceOrder,
} from "@books/api-client";
const commerce = commerceClient(<T,>(p: string, o?: RequestInit) =>
  request<T>("/api", p, o),
);
const message = (e: unknown) =>
  e instanceof ApiError
    ? [e.message, ...Object.values(e.fields).flat()].join(" ")
    : e instanceof Error
      ? e.message
      : "Please retry.";
const fmt = (v: string | undefined, c: "USD" | "CAD") =>
  displayMoney(v ?? null, c);
export function CartView({
  currency,
  market,
}: {
  currency: "USD" | "CAD";
  market: "US" | "CA";
}) {
  const [cart, setCart] = useState<CommerceCart | null>(null),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      setCart((await commerce.cart(currency, market)).data);
    } catch (e) {
      setNotice(message(e));
    }
  }, [currency, market]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  async function run(
    fn: () => Promise<unknown>,
    success = "Your cart has been updated.",
  ) {
    setBusy(true);
    setNotice("");
    try {
      await fn();
      notify({ message: success, kind: "success" });
      await load();
      window.dispatchEvent(new Event("pine:cart-updated"));
    } catch (e) {
      notify({ message: message(e), kind: "error" });
      await load();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="pine-bag-workspace">
      <nav className="pine-breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span>/</span>
        <span>Your Book Bag</span>
      </nav>
      <div className="pine-bag-heading">
        <div>
          <span className="pine-page-eyebrow">
            SAVE A LITTLE SPACE ON YOUR SHELF
          </span>
          <h1>Your book bag</h1>
          <p>A good story is always worth bringing home.</p>
        </div>
        <Link href="/books">
          <ShopIcon name="arrow" size={17} />
          Continue shopping
        </Link>
      </div>
      <nav className="pine-market-tabs" aria-label="Shopping market">
        <Link
          aria-current={currency === "USD" ? "page" : undefined}
          href="/cart?currency=USD&market=US"
        >
          USD / US bag
        </Link>
        <Link
          aria-current={currency === "CAD" ? "page" : undefined}
          href="/cart?currency=CAD&market=CA"
        >
          CAD / Canada bag
        </Link>
      </nav>
      {notice && (
        <p role="status" className="pine-bag-notice">
          {notice}
        </p>
      )}
      <div className="pine-bag-layout">
        <div className="pine-bag-items">
          <div className="pine-bag-section-title">
            <h2>Your selection</h2>
            <span>
              {cart ? cart.items.reduce((sum, i) => sum + i.quantity, 0) : 0}{" "}
              {cart?.items.reduce((sum, i) => sum + i.quantity, 0) === 1
                ? "item"
                : "items"}
            </span>
          </div>
          {!cart ? (
            <div className="pine-bag-empty">
              {notice ? (
                <>
                  <ShopIcon name="book" size={40} />
                  <h2>Your bag could not be loaded.</h2>
                  <p>Refresh your bag to try again.</p>
                </>
              ) : (
                <>
                  <span className="pine-inline-spinner" aria-hidden="true" />
                  <p role="status">Loading cart...</p>
                </>
              )}
            </div>
          ) : cart.items.length ? (
            cart.items.map((i) => (
              <article className="pine-bag-item" key={i.id}>
                <Link
                  href={
                    "/books/" +
                    i.slug +
                    "?" +
                    new URLSearchParams({ currency, territory: market })
                  }
                  className="pine-bag-cover"
                >
                  {i.cover_url ? (
                    <Image
                      src={i.cover_url}
                      alt={i.title}
                      width={90}
                      height={135}
                      unoptimized
                    />
                  ) : (
                    <div>
                      <ShopIcon name="book" size={25} />
                      <strong>{i.title}</strong>
                      <span>PINE BOOK</span>
                    </div>
                  )}
                </Link>
                <div className="pine-bag-item-copy">
                  <span className="pine-bag-format">
                    {i.edition_format.toUpperCase()} &middot;{" "}
                    {i.fulfillment_method === "digital"
                      ? "Digital edition"
                      : "Print edition"}
                  </span>
                  <h2>
                    <Link
                      href={
                        "/books/" +
                        i.slug +
                        "?" +
                        new URLSearchParams({ currency, territory: market })
                      }
                    >
                      {i.title}
                    </Link>
                  </h2>
                  <p>From {i.seller}</p>
                  <span className="pine-bag-unit-price">
                    {fmt(i.unit_price ?? undefined, currency)} each
                  </span>
                  {!i.available && (
                    <p role="alert" className="pine-item-unavailable">
                      This item is unavailable. Remove it before checkout.
                    </p>
                  )}
                  <div className="pine-bag-item-controls">
                    <label>
                      <span className="pine-sr-only">
                        Quantity for {i.title}
                      </span>
                      <AnimateInput
                        aria-label={"Quantity for " + i.title}
                        type="number"
                        min={1}
                        max={i.fulfillment_method === "digital" ? 1 : 20}
                        disabled={busy}
                        defaultValue={i.quantity}
                        key={i.id + ":" + cart.version}
                        onBlur={(e) => {
                          const quantity = Number(e.target.value);
                          if (quantity !== i.quantity)
                            void run(() =>
                              commerce.item(i.id, {
                                currency,
                                market,
                                quantity,
                                version: cart.version,
                              }),
                            );
                        }}
                      />
                    </label>
                    <AnimateButton
                      disabled={busy}
                      className="pine-remove-item"
                      onClick={() =>
                        void run(
                          () =>
                            commerce.item(
                              i.id,
                              { currency, market, version: cart.version },
                              true,
                            ),
                          `${i.title} removed from your cart.`,
                        )
                      }
                      aria-label={"Remove " + i.title}
                    >
                      Remove
                    </AnimateButton>
                  </div>
                </div>
                <strong className="pine-bag-line-total">
                  {fmt(i.line_total ?? undefined, currency)}
                </strong>
              </article>
            ))
          ) : (
            <div className="pine-bag-empty">
              <span className="pine-bag-empty-icon">
                <ShopIcon name="cart" size={43} />
              </span>
              <h2>Your bag is empty.</h2>
              <p>Your next favorite story is waiting to be discovered.</p>
              <AnimateLink
                href="/books"
                className="pine-button pine-button-gold"
              >
                Browse books
                <ShopIcon name="arrow" size={17} />
              </AnimateLink>
            </div>
          )}
          <div className="pine-bag-tools">
            <AnimateButton
              disabled={busy}
              onClick={() => void run(() => commerce.merge(currency, market))}
              aria-label="Merge guest bag after sign in"
            >
              <ShopIcon name="return" size={16} />
              Restore guest bag
            </AnimateButton>
            <AnimateButton disabled={busy} onClick={() => void load()}>
              <ShopIcon name="refresh" size={15} />
              Refresh cart
            </AnimateButton>
          </div>
        </div>
        <aside className="pine-bag-summary">
          <span className="pine-page-eyebrow">YOUR NEXT CHAPTER</span>
          <h2>Order summary</h2>
          <div className="pine-summary-row">
            <span>Subtotal</span>
            <strong>{cart ? fmt(cart.subtotal, currency) : "\u2014"}</strong>
          </div>
          <div className="pine-summary-row">
            <span>Shipping &amp; taxes</span>
            <small>Calculated at checkout</small>
          </div>
          <div className="pine-summary-subtotal">
            <span>Estimated subtotal</span>
            <strong>{cart ? fmt(cart.subtotal, currency) : "\u2014"}</strong>
          </div>
          <p>
            Current prices are estimates. Checkout confirms a fresh server
            quote.
          </p>
          {cart?.items.length ? (
            <AnimateLink
              className="pine-button pine-button-gold"
              href={"/checkout?currency=" + currency + "&market=" + market}
            >
              Review checkout
              <ShopIcon name="arrow" size={18} />
            </AnimateLink>
          ) : (
            <AnimateLink href="/books" className="pine-button pine-button-gold">
              Discover your next read
              <ShopIcon name="arrow" size={17} />
            </AnimateLink>
          )}
          <Link href="/login" className="pine-bag-signin">
            Sign in to place an order
          </Link>
          <div className="pine-bag-reassurance">
            <ShopIcon name="shield" size={21} />
            <span>
              Secure checkout<small>Your information stays protected.</small>
            </span>
          </div>
        </aside>
      </div>
    </section>
  );
}

export function CheckoutView({
  currency,
  market,
}: {
  currency: "USD" | "CAD";
  market: "US" | "CA";
}) {
  const router = useRouter();
  const [quote, setQuote] = useState<CommerceQuote | null>(null),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [confirmed, setConfirmed] = useState(false);
  const key = useRef("");
  async function calculate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setNotice("");
    setQuote(null);
    setConfirmed(false);
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<
      string,
      string
    >;
    try {
      const address = f.recipient
        ? {
            recipient: f.recipient,
            line1: f.line1,
            city: f.city,
            region: f.region,
            postal_code: f.postal_code,
            country: market,
          }
        : undefined;
      setQuote(
        (
          await commerce.quote({
            currency,
            market,
            channel: "web",
            coupon: f.coupon || undefined,
            address,
            billing_location: {
              country: market,
              region: f.region,
              postal_code: f.postal_code,
            },
          })
        ).data,
      );
      key.current = crypto.randomUUID();
    } catch (e) {
      setNotice(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="split">
      <form method="post" className="form" onSubmit={(e) => void calculate(e)}>
        <p>
          {currency} / {market}. Shipping details are required for print. Region
          and postal code are required for tax.
        </p>
        {[
          ["recipient", "Recipient"],
          ["line1", "Street address"],
          ["city", "City"],
          ["region", "State / province"],
          ["postal_code", "Postal code"],
          ["coupon", "Coupon code"],
        ].map(([name, label]) => (
          <label key={name}>
            {label}
            <AnimateInput
              name={name}
              required={["region", "postal_code"].includes(name)}
              autoComplete={name === "postal_code" ? "postal-code" : "off"}
            />
          </label>
        ))}
        <AnimateButton disabled={busy}>Review totals</AnimateButton>
        <Link href={`/cart?currency=${currency}&market=${market}`}>
          Edit cart
        </Link>
      </form>
      <div className="stack">
        <p className="notice">
          Stripe sandbox only. Tax and shipping quotes are provisional test
          values. Live commerce is disabled.
        </p>
        {notice ? <p role="alert">{notice}</p> : null}
        {quote ? (
          <>
            <h2>Your server quote</h2>
            <p>
              Quote {quote.quote_id}; expires{" "}
              {new Date(quote.expires_at).toISOString()}
            </p>
            {quote.items.map((i) => (
              <article key={i.sku_id} className="panel">
                <h3>{i.title}</h3>
                <p>
                  {i.seller} / {i.format} / quantity {i.quantity}
                </p>
                <p>
                  Base {fmt(i.base_unit_price, currency)}; discount{" "}
                  {fmt(i.discounts, currency)}; tax {fmt(i.taxes, currency)};
                  shipping {fmt(i.shipping, currency)}; line{" "}
                  {fmt(i.item_total, currency)}
                </p>
              </article>
            ))}
            {["subtotal", "discounts", "taxes", "shipping", "total"].map(
              (k) => (
                <p key={k}>
                  {k.toUpperCase()}: {fmt(quote[k as "total"], currency)}
                </p>
              ),
            )}
            {quote.policy_requirements.length ? (
              <p role="alert">{quote.policy_requirements.join(", ")}</p>
            ) : null}
            <label>
              <AnimateInput
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              I confirm these sandbox totals
            </label>
            <AnimateButton
              disabled={
                busy || !confirmed || !quote.payment_channels_allowed.length
              }
              onClick={async () => {
                setBusy(true);
                setNotice("");
                try {
                  const s = (await commerce.start(quote.quote_id, key.current))
                    .data;
                  sessionStorage.setItem("books_checkout_session", s.id);
                  router.push("/checkout/payment?session_id=" + s.id);
                } catch (e) {
                  setNotice(message(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Create checkout session
            </AnimateButton>
          </>
        ) : null}
      </div>
    </section>
  );
}
export function PaymentView({
  sessionId,
  payment = false,
}: {
  sessionId?: string;
  payment?: boolean;
}) {
  const [status, setStatus] = useState<CommerceSession | null>(null),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const id = useRef(sessionId);
  const load = useCallback(async () => {
    id.current ??=
      sessionStorage.getItem("books_checkout_session") ?? undefined;
    if (!id.current) {
      setNotice(
        "No checkout to recover. Open your order history or start checkout.",
      );
      return;
    }
    try {
      setStatus((await commerce.status(id.current)).data);
    } catch (e) {
      setNotice(message(e));
    }
  }, []);
  useEffect(() => {
    void Promise.resolve().then(load);
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, [load]);
  const paid =
    status &&
    ["succeeded", "partially_refunded", "refunded"].includes(
      status.payment_status,
    );
  return (
    <section className="panel stack">
      <h1>
        {paid
          ? "Payment verified"
          : status &&
              ["failed", "expired", "cancelled", "exception"].includes(
                status.status,
              )
            ? "Checkout needs attention"
            : "Awaiting payment confirmation"}
      </h1>
      <p>
        A redirect or browser close never proves payment. This screen reads
        server-verified state.
      </p>
      {status ? (
        <>
          <p>
            Session {status.id}: {status.status}
          </p>
          <p>
            Payment: {status.payment_status}; expires{" "}
            {new Date(status.expires_at).toISOString()}
          </p>
          <p>{status.failure_code}</p>
          <Link href={"/account/orders/" + status.order_id}>
            View order {status.order_number}
          </Link>
          {payment &&
          !paid &&
          ["quoted", "payment_pending"].includes(status.status) ? (
            <AnimateButton
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setNotice("");
                try {
                  const s = (await commerce.payment(status.id)).data;
                  if (s.hosted_url) {
                    const url = new URL(s.hosted_url);
                    if (
                      url.protocol !== "https:" ||
                      url.hostname !== "checkout.stripe.com"
                    )
                      throw Error("Unexpected payment URL.");
                    window.location.assign(s.hosted_url);
                  } else await load();
                } catch (e) {
                  setNotice(message(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Open Stripe sandbox checkout
            </AnimateButton>
          ) : null}
          {!paid && ["quoted", "payment_pending"].includes(status.status) ? (
            <AnimateButton
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await commerce.cancel(status.id);
                  await load();
                } catch (e) {
                  setNotice(message(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Cancel unpaid checkout
            </AnimateButton>
          ) : null}
        </>
      ) : null}
      {notice ? <p role="alert">{notice}</p> : null}
      <AnimateButton onClick={() => void load()}>
        Check payment status
      </AnimateButton>
      <Link href="/checkout">Request a new quote</Link>
      <Link href="/account/orders">Order history</Link>
    </section>
  );
}
export function CustomerOrders({ id }: { id?: number }) {
  const [orders, setOrders] = useState<CommerceOrder[]>([]),
    [page, setPage] = useState(1),
    [last, setLast] = useState(1),
    [status, setStatus] = useState(""),
    [error, setError] = useState("");
  const refundKey = useRef("");
  const load = useCallback(async () => {
    try {
      if (id) {
        setOrders([(await commerce.order(id)).data]);
      } else {
        const p = await commerce.orders(
          "customer",
          new URLSearchParams({
            page: String(page),
            ...(status ? { status } : {}),
          }).toString(),
        );
        setOrders(p.data);
        setLast(p.meta.last_page);
      }
    } catch (e) {
      setError(message(e));
    }
  }, [id, page, status]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  return (
    <section className="stack">
      <h1>Orders</h1>
      {!id ? (
        <label>
          Status filter
          <AnimateSelect
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All</option>
            {["pending_payment", "confirmed", "cancelled", "exception"].map(
              (s) => (
                <option key={s}>{s}</option>
              ),
            )}
          </AnimateSelect>
        </label>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
      {orders.map((o) => (
        <article key={o.id} className="panel stack">
          <h2>
            <Link href={"/account/orders/" + o.id}>{o.order_number}</Link>
          </h2>
          <p>
            {o.status} / payment {o.payment_status} / {fmt(o.total, o.currency)}
          </p>
          {o.status === "pending_payment" ? (
            <Link
              href={"/checkout/payment?session_id=" + o.checkout_session_id}
            >
              Recover unpaid checkout
            </Link>
          ) : null}
          {o.items.map((i) => (
            <div key={i.id}>
              <h3>{i.title}</h3>
              <p>
                {i.seller} / {i.format} / quantity {i.quantity} /{" "}
                {fmt(i.item_total, o.currency)} / refunded{" "}
                {fmt(i.refunded_amount, o.currency)} / {i.status}
              </p>
            </div>
          ))}
          {o.refunds?.map((r) => (
            <p key={r.id}>
              Refund {r.id}: {r.status}, {fmt(r.amount, o.currency)}
            </p>
          ))}
          {id ? <OrderDelivery id={o.id} /> : null}
          {id && o.allowed_actions?.includes("refund_request") ? (
            <form
              method="post"
              className="form"
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                refundKey.current ||= crypto.randomUUID();
                try {
                  await commerce.refund(
                    o.id,
                    String(f.get("reason")),
                    f.get("allocations")
                      ? String(f.get("allocations"))
                          .split(",")
                          .map((value) => {
                            const [id, amount] = value.trim().split(":");
                            return { order_item_id: Number(id), amount };
                          })
                      : undefined,
                    refundKey.current,
                  );
                  setError(
                    "Refund requested. Staff approval and provider confirmation are required.",
                  );
                  await load();
                  refundKey.current = "";
                } catch (e) {
                  setError(message(e));
                }
              }}
            >
              <label>
                Refund request reason
                <AnimateTextarea name="reason" required minLength={10} />
              </label>
              <label>
                Partial allocations (item ID:amount, comma-separated; blank for
                remaining full order)
                <AnimateInput name="allocations" />
              </label>
              <AnimateButton>Request refund review</AnimateButton>
            </form>
          ) : null}
          <Link href="/account/support">Contact support</Link>
        </article>
      ))}
      <AnimateButton onClick={() => void load()}>Refresh orders</AnimateButton>
      {!id ? (
        <div className="row">
          <AnimateButton
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous page
          </AnimateButton>
          <span>
            Page {page} of {last}
          </span>
          <AnimateButton
            disabled={page >= last}
            onClick={() => setPage((p) => p + 1)}
          >
            Next page
          </AnimateButton>
        </div>
      ) : null}
    </section>
  );
}
