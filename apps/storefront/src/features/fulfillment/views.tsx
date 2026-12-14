"use client";
import { AnimateButton, AnimateInput } from "@/components/ui/animated";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  request,
  fulfillmentClient,
  type DigitalEntitlement,
  type OrderFulfillment,
  type FulfillmentPage,
} from "@books/api-client";
import { Download } from "@/components/purchase";
const client = fulfillmentClient(<T,>(path: string, options?: RequestInit) =>
  request<T>("/api", path, options),
);
export function DigitalLibrary({ id }: { id?: number }) {
  const [page, setPage] = useState(1),
    [filter, setFilter] = useState(""),
    [value, setValue] = useState<FulfillmentPage<DigitalEntitlement> | null>(
      null,
    ),
    [detail, setDetail] = useState<DigitalEntitlement | null>(null),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    const load = id
      ? client.entitlement(id).then((r) => {
          if (active) {
            setDetail(r.data);
            setError("");
          }
        })
      : client
          .library(
            new URLSearchParams({ page: String(page), q: filter }).toString(),
          )
          .then((r) => {
            if (active) {
              setValue(r.data);
              setError("");
            }
          });
    void load.catch((e) => {
      if (active)
        setError(e instanceof Error ? e.message : "Library unavailable.");
    });
    return () => {
      active = false;
    };
  }, [id, page, filter, revision]);
  const rows = detail ? [detail] : (value?.data ?? []);
  return (
    <section>
      <span className="eyebrow">Your purchased editions</span>
      <h1>My Digital Library</h1>
      <p>
        Save EPUB, PDF and audiobook files to your device. Access is checked
        each time you request a download.
      </p>
      <nav className="tabs">
        <Link href="/account/orders">Orders</Link>
        <Link href="/account/library">Library</Link>
        <Link href="/account/support">Support</Link>
      </nav>
      {!id ? (
        <label>
          Find a book
          <AnimateInput
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setPage(1);
            }}
          />
        </label>
      ) : null}
      <AnimateButton onClick={() => setRevision((v) => v + 1)}>
        Refresh access
      </AnimateButton>
      {error ? (
        <p role="alert">{error}</p>
      ) : !value && !detail ? (
        <p role="status">Loading your library </p>
      ) : rows.length === 0 ? (
        <p>No digital purchases are available yet.</p>
      ) : null}
      <div className="grid">
        {rows.map((e) => (
          <article className="panel" key={e.id}>
            <h2>
              <Link href={"/account/library/" + e.id}>{e.title}</Link>
            </h2>
            <span className="badge">
              {e.edition_format.toUpperCase()} {e.status}
            </span>
            <p>Purchased {new Date(e.granted_at).toLocaleDateString()}</p>
            <p>{e.access_message}</p>
            {e.download_allowed ? (
              <Download id={e.id} />
            ) : (
              <Link href="/account/support">Get help with access</Link>
            )}
          </article>
        ))}
      </div>
      {value ? (
        <nav aria-label="Library pages">
          <AnimateButton
            disabled={page <= 1}
            onClick={() => setPage((v) => v - 1)}
          >
            Previous
          </AnimateButton>
          <span>
            Page {value.current_page} of {value.last_page}
          </span>
          <AnimateButton
            disabled={page >= value.last_page}
            onClick={() => setPage((v) => v + 1)}
          >
            Next
          </AnimateButton>
        </nav>
      ) : null}
    </section>
  );
}
export function OrderDelivery({ id }: { id: number }) {
  const [value, setValue] = useState<OrderFulfillment | null>(null),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    void client
      .order(id)
      .then((r) => {
        if (active) {
          setValue(r.data);
          setError("");
        }
      })
      .catch((e) => {
        if (active)
          setError(e instanceof Error ? e.message : "Delivery unavailable.");
      });
    return () => {
      active = false;
    };
  }, [id, revision]);
  return (
    <section className="panel">
      <h2>Delivery and tracking</h2>
      <AnimateButton onClick={() => setRevision((v) => v + 1)}>
        Refresh delivery
      </AnimateButton>
      {error ? <p role="alert">{error}</p> : null}
      {!value && !error ? <p role="status">Loading delivery </p> : null}
      {value?.items.map((i) => (
        <article key={i.order_item_id}>
          <h3>
            {i.title} {i.format}
          </h3>
          <p>{i.status.replaceAll("_", " ")}</p>
          {i.entitlement_id ? (
            <Link href={"/account/library/" + i.entitlement_id}>
              Open purchased edition
            </Link>
          ) : null}
          <ol>
            {i.events.map((e, n) => (
              <li key={n}>
                {e.status.replaceAll("_", " ")}{" "}
                {new Date(e.received_at).toLocaleString()}
              </li>
            ))}
          </ol>
          {i.exceptions.map((e, n) => (
            <p key={n} role="status">
              Delivery needs attention: {e.category.replaceAll("_", " ")}.
              Please contact support.
            </p>
          ))}
        </article>
      ))}
      {value?.shipments.map((s) => (
        <article key={s.id}>
          <h3>
            {s.carrier} {s.status}
          </h3>
          <p>Tracking: {s.tracking_number}</p>
          {s.tracking_url ? (
            <a href={s.tracking_url} target="_blank" rel="noreferrer">
              Track shipment
            </a>
          ) : (
            <p>
              {value.mode === "mock"
                ? "Test tracking only; no physical shipment has been created."
                : "Carrier tracking link is not available yet."}
            </p>
          )}
          <ol>
            {s.events.map((e, n) => (
              <li key={n}>
                {e.status} {new Date(e.occurred_at).toLocaleString()}
              </li>
            ))}
          </ol>
        </article>
      ))}
    </section>
  );
}
