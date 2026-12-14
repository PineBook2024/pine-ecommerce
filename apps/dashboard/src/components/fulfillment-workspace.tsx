"use client";
import { RecordManager } from "@/components/admin/record-details";
import { RecordTable } from "@/components/ui/data-table";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  request,
  fulfillmentClient,
  type OrderFulfillment,
  type PodProduct,
  type FulfillmentException,
  type PodOrderSummary,
  type PodOrderDetail,
  type FulfillmentShipment,
} from "@books/api-client";
const api = fulfillmentClient(<T,>(p: string, o?: RequestInit) =>
  request<T>("/api", p, o),
);
export function SellerDelivery({ id }: { id: number }) {
  const [value, setValue] = useState<OrderFulfillment | null>(null),
    [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setValue((await api.order(id, true)).data);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delivery unavailable.");
    }
  }, [id]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  return (
    <section className="panel">
      <h2>Line-item fulfillment</h2>
      <Link prefetch={false} href="/seller/pod-products">
        Print readiness
      </Link>
      <button onClick={() => void load()}>Refresh fulfillment</button>
      {error ? <p role="alert">{error}</p> : null}
      {value?.items.map((i) => (
        <article key={i.order_item_id}>
          <h3>{i.title}</h3>
          <p>
            {i.status}{" "}
            {i.pod_state ?? i.digital_status ?? "Awaiting fulfillment"}
          </p>
          <ol>
            {i.events.map((e, n) => (
              <li key={n}>
                {e.status} {new Date(e.received_at).toLocaleString()}
              </li>
            ))}
          </ol>
          {i.exceptions.map((e, n) => (
            <p key={n}>
              {e.category}: {e.next_action}
            </p>
          ))}
        </article>
      ))}
      {value?.shipments.map((s) => (
        <p key={s.id}>
          {s.carrier} {s.tracking_number} {s.status}{" "}
          {s.tracking_url ? (
            <a href={s.tracking_url} target="_blank" rel="noreferrer">
              Track
            </a>
          ) : null}
        </p>
      ))}
      <p>
        Only your line items are shown. Customer addresses and other sellers
        lines are withheld.
      </p>
    </section>
  );
}
export function FulfillmentWorkspace({
  view,
  id,
  seller = false,
}: {
  view: string;
  id?: number;
  seller?: boolean;
}) {
  const [products, setProducts] = useState<PodProduct[]>([]),
    [exceptions, setExceptions] = useState<FulfillmentException[]>([]),
    [orders, setOrders] = useState<PodOrderSummary[]>([]),
    [detail, setDetail] = useState<PodOrderDetail | null>(null),
    [shipments, setShipments] = useState<FulfillmentShipment[]>([]),
    [page, setPage] = useState(1),
    [last, setLast] = useState(1),
    [status, setStatus] = useState(""),
    [q, setQ] = useState(""),
    [reason, setReason] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const query = new URLSearchParams({
        page: String(page),
        ...(status ? { status } : {}),
        ...(q ? { q } : {}),
      }).toString();
      if (seller) {
        const r = await api.products(page);
        setProducts(r.data.data);
        setLast(r.data.last_page);
      } else if (view === "fulfillment-exceptions") {
        const r = await api.exceptions(query);
        setExceptions(r.data.data);
        setLast(r.data.last_page);
      } else if (view === "shipments") {
        const r = await api.shipments(query);
        setShipments(r.data.data);
        setLast(r.data.last_page);
      } else if (id) {
        setDetail((await api.podOrder(id)).data);
      } else {
        const r = await api.podOrders(query);
        setOrders(r.data.data);
        setLast(r.data.last_page);
      }
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Unable to load fulfillment.");
    }
  }, [seller, view, id, page, status, q]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setNotice("");
    try {
      await action();
      setNotice("Action recorded. Refresh after queued processing.");
      await load();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  }
  const statuses =
    view === "fulfillment-exceptions"
      ? ["open", "resolved"]
      : view === "shipments"
        ? ["shipped", "delivered"]
        : [
            "blocked",
            "queued",
            "submitting",
            "accepted",
            "in_production",
            "shipped",
            "delivered",
            "rejected",
            "error",
            "cancelled",
          ];
  return (
    <section className="stack">
      <h1>
        {seller
          ? "Print readiness"
          : view === "fulfillment-exceptions"
            ? "Fulfillment exceptions"
            : view === "shipments"
              ? "Shipment monitoring"
              : "POD orders"}
      </h1>
      <p>
        Production POD integration is blocked pending a contracted provider.
        Mock statuses describe test operations only.
      </p>
      <nav className="tabs">
        {seller ? (
          <Link prefetch={false} href="/seller/orders">
            Sales orders
          </Link>
        ) : (
          <>
            <Link prefetch={false} href="/admin/pod-fulfillment">
              POD orders
            </Link>
            <Link prefetch={false} href="/admin/fulfillment-exceptions">
              Exceptions
            </Link>
            <Link prefetch={false} href="/admin/shipments">
              Shipments
            </Link>
          </>
        )}
      </nav>
      <button onClick={() => void load()} disabled={busy}>
        Refresh fulfillment
      </button>
      {notice ? <p role="status">{notice}</p> : null}
      {!seller && !id ? (
        <div className="bar">
          <label>
            Status
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All</option>
              {statuses.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          {view !== "pod-fulfillment" ? (
            <label>
              Search
              <input
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
              />
            </label>
          ) : null}
        </div>
      ) : null}
      {!seller ? (
        <label>
          Action reason
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            minLength={8}
            maxLength={500}
          />
        </label>
      ) : null}
      {seller ? (
        products.map((p) => (
          <article className="panel" key={p.id}>
            <h2>
              {p.title} {p.edition_format}
            </h2>
            <p>
              SKU {p.id} {p.readiness_status} version{" "}
              {p.product_version ?? "none"}
            </p>
            <ul>
              {p.errors.map((e) => (
                <li key={e}>{e.replaceAll("_", " ")}</li>
              ))}
            </ul>
            <button
              disabled={busy}
              onClick={() => void run(() => api.validate(p.edition_id))}
            >
              Validate print assets
            </button>
          </article>
        ))
      ) : view === "fulfillment-exceptions" ? (
        <RecordTable
          title="Fulfillment exceptions"
          data={exceptions as unknown as Record<string, unknown>[]}
          renderActions={(_, index) => {
            const e = exceptions[index];
            return (
              <RecordManager
                feedback={notice}
                title={`fulfillment exception ${e.id}`}
              >
                <article className="panel" key={e.id}>
                  <h2>
                    Item {e.order_item_id}: {e.category.replaceAll("_", " ")}
                  </h2>
                  <p>
                    {e.status} {e.next_action}
                  </p>
                  {e.pod_order_id ? (
                    <Link
                      prefetch={false}
                      href={"/admin/pod-fulfillment/" + e.pod_order_id}
                    >
                      Inspect POD order
                    </Link>
                  ) : null}
                  {e.status === "open" ? (
                    <div className="bar">
                      <button
                        disabled={busy || reason.trim().length < 8}
                        onClick={() =>
                          void run(() =>
                            api.exceptionAction(
                              e.id,
                              "retry",
                              e.version,
                              reason,
                            ),
                          )
                        }
                      >
                        Retry safely
                      </button>
                      <button
                        disabled={busy || reason.trim().length < 8}
                        onClick={() =>
                          void run(() =>
                            api.exceptionAction(
                              e.id,
                              "resolve",
                              e.version,
                              reason,
                            ),
                          )
                        }
                      >
                        Resolve with reason
                      </button>
                    </div>
                  ) : (
                    <p>{e.resolution_reason}</p>
                  )}
                </article>
              </RecordManager>
            );
          }}
        />
      ) : view === "shipments" ? (
        <RecordTable
          title="Shipments"
          data={shipments as unknown as Record<string, unknown>[]}
          renderActions={(_, index) => {
            const s = shipments[index];
            return (
              <RecordManager feedback={notice} title={`shipment ${s.id}`}>
                <article key={s.id} className="panel">
                  <h2>
                    {s.carrier} {s.status}
                  </h2>
                  <p>
                    Item {s.order_item_id} {s.tracking_number}
                  </p>
                  {s.tracking_url ? (
                    <a href={s.tracking_url} target="_blank" rel="noreferrer">
                      Carrier tracking
                    </a>
                  ) : null}
                  <ol>
                    {s.events.map((e, n) => (
                      <li key={n}>
                        {e.status} {e.occurred_at}
                      </li>
                    ))}
                  </ol>
                </article>
              </RecordManager>
            );
          }}
        />
      ) : detail ? (
        <article className="panel">
          <h2>POD order {detail.id}</h2>
          <p>
            {detail.status} provider {detail.mode} attempts{" "}
            {detail.attempt_count}
          </p>
          <p>
            External reference:{" "}
            {detail.external_id ?? "Unlinked; reconcile existing request"}
          </p>
          <p>{detail.exception}</p>
          {detail.costs ? (
            <p>
              Immutable provider quote: print {detail.costs.print_cost}{" "}
              {detail.costs.currency}; shipping {detail.costs.shipping_cost}{" "}
              {detail.costs.currency}. Provider costs are separate from retail
              price and seller payouts.
            </p>
          ) : null}
          <button
            disabled={
              busy ||
              reason.trim().length < 8 ||
              !["queued", "blocked", "accepted", "submitting"].includes(
                detail.status,
              )
            }
            onClick={() => void run(() => api.cancel(detail.id, reason))}
          >
            Request provider cancellation
          </button>
          <ol>
            {detail.events.map((e) => (
              <li key={e.id}>
                {e.status} {e.received_at} {e.processing_status}
                {e.error_code ? "   " + e.error_code : ""}
              </li>
            ))}
          </ol>
        </article>
      ) : (
        <RecordTable
          title="POD orders"
          data={orders as unknown as Record<string, unknown>[]}
          renderActions={(row) => (
            <Link
              prefetch={false}
              className="bh-table-open"
              href={"/admin/pod-fulfillment/" + row.id}
            >
              View fulfillment ?
            </Link>
          )}
        />
      )}
      {!id ? (
        <nav aria-label="Fulfillment pages">
          <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </button>
          <span>
            Page {page} of {last}
          </span>
          <button disabled={page >= last} onClick={() => setPage((p) => p + 1)}>
            Next
          </button>
        </nav>
      ) : null}
    </section>
  );
}
