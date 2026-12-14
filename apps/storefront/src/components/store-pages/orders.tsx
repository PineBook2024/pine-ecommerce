"use client";
import {
  AnimateButton,
  AnimateInput,
  AnimateSelect,
} from "@/components/ui/animated";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  commerceClient,
  request,
  displayMoney,
  type CommerceOrder,
  type CommercePage,
} from "@books/api-client";
import { ShopIcon } from "@/components/home/icon";
import { CustomerOrders } from "@/features/commerce/views";
import styles from "./orders.module.css";
const client = commerceClient(<T,>(path: string, options?: RequestInit) =>
  request<T>("/api", path, options),
);
const label = (text: string) =>
  text.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
export function OrdersScreen({ id }: { id?: number }) {
  const [value, setValue] = useState<CommercePage<CommerceOrder> | null>(null);
  const [page, setPage] = useState(1),
    [status, setStatus] = useState(""),
    [search, setSearch] = useState(""),
    [revision, setRevision] = useState(0),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    if (id) return;
    let current = true;
    void client
      .orders(
        "customer",
        new URLSearchParams({
          page: String(page),
          ...(status ? { status } : {}),
        }).toString(),
      )
      .then((result) => {
        if (current) {
          setValue(result);
          setError("");
        }
      })
      .catch((failure) => {
        if (current)
          setError(
            failure instanceof Error
              ? failure.message
              : "Orders are temporarily unavailable.",
          );
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [id, page, status, revision]);
  const rows = (value?.data ?? []).filter(
    (order) =>
      !search ||
      [order.order_number, ...order.items.map((item) => item.title)]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <main className={styles.page}>
      <nav className={styles.breadcrumb} aria-label="Breadcrumb">
        <Link href="/account">My account</Link>
        <span>/</span>
        <span>{id ? "Order details" : "Orders"}</span>
      </nav>
      <div className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>YOUR READING JOURNEY</span>
          <h1>{id ? "Order details" : "Your orders"}</h1>
          <p>
            Every good story starts here. Follow your purchases and manage your
            orders.
          </p>
        </div>
        <Link href="/books" className={styles.shopLink}>
          Continue browsing <ShopIcon name="arrow" size={17} />
        </Link>
      </div>
      <nav className={styles.tabs} aria-label="Account navigation">
        <Link href="/account">Overview</Link>
        <Link href="/account/orders" aria-current="page">
          Orders
        </Link>
        <Link href="/account/library">Digital library</Link>
        <Link href="/account/wishlist">Wishlist</Link>
        <Link href="/account/support">Help & support</Link>
      </nav>
      {id ? (
        <div className={styles.details}>
          <Link href="/account/orders" className={styles.back}>
            Back to all orders
          </Link>
          <CustomerOrders id={id} />
        </div>
      ) : (
        <>
          <section className={styles.summary} aria-label="Order summary">
            <div>
              <span className={styles.summaryIcon}>
                <ShopIcon name="cart" size={24} />
              </span>
              <div>
                <span>Total orders</span>
                <strong>{value ? value.meta.total : "—"}</strong>
              </div>
            </div>
            <div>
              <span className={styles.summaryIcon}>
                <ShopIcon name="book" size={24} />
              </span>
              <div>
                <span>Orders on this page</span>
                <strong>{value ? value.data.length : "—"}</strong>
              </div>
            </div>
            <aside>
              <ShopIcon name="shield" size={24} />
              <p>
                Need a hand with a purchase?
                <Link href="/account/support">
                  We are here to help <ShopIcon name="arrow" size={14} />
                </Link>
              </p>
            </aside>
          </section>
          <section
            className={styles.workspace}
            aria-label="Your order history"
            aria-busy={loading}
          >
            <div className={styles.toolbar}>
              <label className={styles.search}>
                <ShopIcon name="search" size={18} />
                <AnimateInput
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search these orders..."
                  aria-label="Search orders on this page"
                />
              </label>
              <label className={styles.filter}>
                Order status
                <AnimateSelect
                  aria-label="Status filter"
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value);
                    setPage(1);
                    setLoading(true);
                  }}
                >
                  <option value="">All orders</option>
                  {[
                    "pending_payment",
                    "confirmed",
                    "cancelled",
                    "exception",
                  ].map((option) => (
                    <option value={option} key={option}>
                      {label(option)}
                    </option>
                  ))}
                </AnimateSelect>
              </label>
              <AnimateButton
                className={styles.refresh}
                onClick={() => {
                  setLoading(true);
                  setRevision((value) => value + 1);
                }}
                disabled={loading}
              >
                <ShopIcon name="refresh" size={16} />
                {loading ? "Loading..." : "Refresh orders"}
              </AnimateButton>
            </div>
            {error ? (
              <div className={styles.error} role="alert">
                {error}
              </div>
            ) : null}
            {loading && !value ? (
              <div className={styles.empty} role="status">
                <span className={styles.spinner} />
                <p>Loading your orders...</p>
              </div>
            ) : !rows.length && !error ? (
              <div className={styles.empty}>
                <span className={styles.emptyIcon}>
                  <ShopIcon name="cart" size={38} />
                </span>
                <h2>
                  {search || status
                    ? "No matching orders"
                    : "Your next story is waiting."}
                </h2>
                <p>
                  {search || status
                    ? "Try another search or order status."
                    : "Your purchases will appear here when you place your first order."}
                </p>
                <Link href="/books">
                  Explore the bookshop <ShopIcon name="arrow" size={16} />
                </Link>
              </div>
            ) : (
              <div className={styles.orderList}>
                {rows.map((order) => (
                  <article className={styles.order} key={order.id}>
                    <header>
                      <div>
                        <span className={styles.orderLabel}>ORDER NUMBER</span>
                        <h2>
                          <Link href={"/account/orders/" + order.id}>
                            {order.order_number}
                          </Link>
                        </h2>
                        {order.placed_at && (
                          <time>
                            {new Date(order.placed_at).toLocaleDateString(
                              "en-US",
                              {
                                year: "numeric",
                                month: "short",
                                day: "numeric",
                              },
                            )}
                          </time>
                        )}
                      </div>
                      <div className={styles.orderStatus}>
                        <span data-status={order.status}>
                          {label(order.status)}
                        </span>
                        <small>Payment: {label(order.payment_status)}</small>
                      </div>
                      <div className={styles.total}>
                        <span>Order total</span>
                        <strong>
                          {displayMoney(order.total ?? null, order.currency)}
                        </strong>
                      </div>
                    </header>
                    <div className={styles.items}>
                      {order.items.map((item) => (
                        <div className={styles.item} key={item.id}>
                          <span className={styles.bookIcon}>
                            <ShopIcon name="book" size={27} />
                          </span>
                          <div>
                            <h3>{item.title}</h3>
                            <p>{item.seller ?? "Independent seller"}</p>
                            <span>
                              {item.format.toUpperCase()}
                              <i />
                              Quantity {item.quantity}
                            </span>
                          </div>
                          <strong>
                            {displayMoney(item.item_total, order.currency)}
                          </strong>
                        </div>
                      ))}
                    </div>
                    <footer>
                      <Link className={styles.helpLink} href="/account/support">
                        Help with this order
                      </Link>
                      <div>
                        {order.status === "pending_payment" &&
                          order.checkout_session_id && (
                            <Link
                              className={styles.paymentLink}
                              href={
                                "/checkout/payment?session_id=" +
                                order.checkout_session_id
                              }
                            >
                              Resume checkout
                            </Link>
                          )}
                        <Link
                          className={styles.detailLink}
                          href={"/account/orders/" + order.id}
                        >
                          View order details <ShopIcon name="arrow" size={16} />
                        </Link>
                      </div>
                    </footer>
                  </article>
                ))}
              </div>
            )}
            {value && (
              <div className={styles.pagination}>
                <span>
                  {value.meta.total}{" "}
                  {value.meta.total === 1 ? "order" : "orders"} · Page {page} of{" "}
                  {Math.max(1, value.meta.last_page)}
                </span>
                <div>
                  <AnimateButton
                    disabled={loading || page <= 1}
                    onClick={() => {
                      setPage((value) => value - 1);
                      setLoading(true);
                    }}
                  >
                    Previous
                  </AnimateButton>
                  <AnimateButton
                    disabled={loading || page >= value.meta.last_page}
                    onClick={() => {
                      setPage((value) => value + 1);
                      setLoading(true);
                    }}
                  >
                    Next
                  </AnimateButton>
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
