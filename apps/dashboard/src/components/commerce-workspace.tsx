"use client";
import { RecordTable } from "@/components/ui/data-table";
import { RecordManager } from "@/components/admin/record-details";
import { SellerDelivery } from "@/components/fulfillment-workspace";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  request,
  ApiError,
  commerceClient,
  displayMoney,
  type CommerceOrder,
  type CommercePayment,
  type CommerceRefund,
  type CommerceSettings,
} from "@books/api-client";
const api = commerceClient(<T,>(p: string, o?: RequestInit) =>
  request<T>("/api", p, o),
);
const message = (e: unknown) =>
  e instanceof ApiError
    ? [e.message, ...Object.values(e.fields).flat()].join(" ")
    : e instanceof Error
      ? e.message
      : "Please retry.";
export function CommerceWorkspace({
  scope,
  view,
  id,
}: {
  scope: "seller" | "admin";
  view: string;
  id?: number;
}) {
  const [orders, setOrders] = useState<CommerceOrder[]>([]),
    [payments, setPayments] = useState<CommercePayment[]>([]),
    [refunds, setRefunds] = useState<CommerceRefund[]>([]),
    [settings, setSettings] = useState<CommerceSettings | null>(null),
    [exceptions, setExceptions] = useState<
      Awaited<ReturnType<typeof api.exceptions>>["data"] | null
    >(null),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [page, setPage] = useState(1),
    [last, setLast] = useState(1),
    [status, setStatus] = useState(""),
    [search, setSearch] = useState("");
  const key = useRef("");
  const load = useCallback(async () => {
    try {
      if (view === "orders") {
        if (id) setOrders([(await api.order(id, scope)).data]);
        else {
          const p = await api.orders(
            scope,
            new URLSearchParams({
              page: String(page),
              ...(status ? { status } : {}),
              ...(search ? { q: search } : {}),
            }).toString(),
          );
          setOrders(p.data);
          setLast(p.meta.last_page);
        }
      } else if (view === "payments") {
        const p = await api.payments(page);
        setPayments(p.data);
        setLast(p.meta.last_page);
      } else if (view === "refunds") {
        const p = await api.refunds(page);
        setRefunds(p.data);
        setLast(p.meta.last_page);
      } else if (view === "checkout-exceptions") {
        setExceptions((await api.exceptions()).data);
      } else setSettings((await api.settings()).data);
    } catch (e) {
      setNotice(message(e));
    }
  }, [scope, view, id, page, status, search]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setNotice("");
    try {
      await action();
      setNotice("Saved. Provider state remains authoritative.");
      key.current = "";
    } catch (e) {
      setNotice(message(e));
    } finally {
      await load();
      setBusy(false);
    }
  }
  function reason(action: () => (text: string) => Promise<unknown>) {
    const text = window.prompt("Reason (at least 10 characters)");
    if (text) void run(() => action()(text));
  }
  return (
    <section className="stack">
      <h1>
        {scope === "seller" ? "Seller " : "Commerce "}
        {view}
      </h1>
      <p>Sandbox commerce. Fulfillment and payouts remain deferred.</p>
      {notice ? (
        <p role="status" className="notice">
          {notice}
        </p>
      ) : null}
      <button onClick={() => void load()}>Refresh records</button>
      {view === "orders" ? (
        <>
          {!id ? (
            <div className="row">
              <label>
                Order status
                <input
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value);
                    setPage(1);
                  }}
                />
              </label>
              <label>
                Order number search
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </label>
            </div>
          ) : null}
          {scope === "seller" ? (
            <Link
              href="/api/seller/order-lines/export"
              prefetch={false}
              download
            >
              Export own order lines (CSV)
            </Link>
          ) : null}
          {!id ? (
            <RecordTable
              title="Orders"
              data={orders as unknown as Record<string, unknown>[]}
              keys={[
                "order_number",
                "status",
                "payment_status",
                "currency",
                scope === "seller" ? "seller_total" : "total",
                "placed_at",
              ]}
              renderActions={(row) => (
                <Link
                  prefetch={false}
                  className="bh-table-open"
                  href={`/${scope}/orders/${row.id}`}
                >
                  View order ?
                </Link>
              )}
            />
          ) : (
            orders.map((o) => (
              <article className="panel stack" key={o.id}>
                <h2>
                  <Link prefetch={false} href={`/${scope}/orders/${o.id}`}>
                    {o.order_number}
                  </Link>
                </h2>
                <p>
                  {o.status}; payment {o.payment_status};{" "}
                  {displayMoney(o.seller_total ?? o.total ?? null, o.currency)}
                </p>
                {id && scope === "seller" ? <SellerDelivery id={o.id} /> : null}
                {o.items.map((i) => (
                  <div key={i.id}>
                    <h3>{i.title}</h3>
                    <p>
                      Line {i.id} / seller {i.seller} / SKU {i.sku_id} /{" "}
                      {i.format} / quantity {i.quantity}
                    </p>
                    <p>
                      {displayMoney(i.item_total, o.currency)}; refunded{" "}
                      {displayMoney(i.refunded_amount, o.currency)}; {i.status}
                    </p>
                  </div>
                ))}
                {o.privacy_notice ? <p>{o.privacy_notice}</p> : null}
                {scope === "admin" && o.status === "pending_payment" ? (
                  <button
                    disabled={busy}
                    onClick={() =>
                      reason(() => (r) => api.cancelOrder(o.id, r))
                    }
                  >
                    Cancel unpaid order {o.id}
                  </button>
                ) : null}
                {id && scope === "admin" ? (
                  <>
                    <h3>History</h3>
                    {o.history?.map((h, i) => (
                      <p key={i}>
                        {h.created_at}: {h.old_status} to {h.new_status};{" "}
                        {h.reason}
                      </p>
                    ))}
                    <h3>Refunds</h3>
                    {o.refunds?.map((r) => (
                      <p key={r.id}>
                        Refund {r.id}: {r.status} / {r.amount} {r.currency}
                      </p>
                    ))}
                  </>
                ) : null}
              </article>
            ))
          )}
        </>
      ) : null}
      {view === "payments" ? (
        <RecordTable
          title="Payments"
          data={payments as unknown as Record<string, unknown>[]}
          renderActions={(_, index) => {
            const p = payments[index];
            return (
              <RecordManager feedback={notice} title={`payment ${p.id}`}>
                <article key={p.id} className="panel stack">
                  <h2>
                    Payment {p.id} / order {p.order_id}
                  </h2>
                  <p>
                    {p.provider}: {p.status} /{" "}
                    {displayMoney(p.amount, p.currency)} / refunded{" "}
                    {displayMoney(p.refunded_amount, p.currency)}
                  </p>
                  <p>
                    {p.payment_external_id}; {p.failure_code}
                  </p>
                  <button
                    disabled={busy}
                    onClick={() => reason(() => (r) => api.reconcile(p.id, r))}
                  >
                    Reconcile payment {p.id}
                  </button>
                </article>
              </RecordManager>
            );
          }}
        />
      ) : null}
      {view === "refunds" ? (
        <>
          <form
            method="post"
            className="panel form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = Object.fromEntries(
                new FormData(e.currentTarget),
              ) as Record<string, string>;
              key.current ||= crypto.randomUUID();
              const items = f.items
                ? f.items.split(",").map((v) => {
                    const [id, amount] = v.trim().split(":");
                    return { order_item_id: Number(id), amount };
                  })
                : undefined;
              void run(() =>
                api.adminRefund(
                  { order_id: Number(f.order_id), reason: f.reason, items },
                  key.current,
                ),
              );
            }}
          >
            <h2>Request a refund</h2>
            <label>
              Order ID
              <input name="order_id" type="number" required min={1} />
            </label>
            <label>
              Allocations (item ID:amount, comma-separated; blank for remaining
              full order)
              <input name="items" />
            </label>
            <label>
              Refund reason
              <textarea name="reason" required minLength={10} />
            </label>
            <button disabled={busy}>Create refund request</button>
          </form>
          {
            <RecordTable
              title="Refunds"
              data={refunds as unknown as Record<string, unknown>[]}
              renderActions={(_, index) => {
                const r = refunds[index];
                return (
                  <RecordManager feedback={notice} title={`refund ${r.id}`}>
                    <article key={r.id} className="panel stack">
                      <h2>
                        Refund {r.id}: {r.status}
                      </h2>
                      <p>
                        Order {r.order_id}; {displayMoney(r.amount, r.currency)}
                        ; version {r.version}
                      </p>
                      <p>
                        {r.reason}; {r.failure_code}; {r.provider_reference}
                      </p>
                      {r.status === "requested" ? (
                        <button
                          disabled={busy}
                          onClick={() =>
                            reason(
                              () => (text) =>
                                api.approveRefund(r.id, r.version, text),
                            )
                          }
                        >
                          Approve refund {r.id}
                        </button>
                      ) : null}
                      {r.status === "submitted" ? (
                        <button
                          disabled={busy}
                          onClick={() =>
                            reason(() => (text) => api.retryRefund(r.id, text))
                          }
                        >
                          Retry same provider refund {r.id}
                        </button>
                      ) : null}
                    </article>
                  </RecordManager>
                );
              }}
            />
          }
        </>
      ) : null}
      {exceptions ? (
        <>
          <h2>Checkout exceptions</h2>
          {exceptions.sessions.map((s) => (
            <p key={s.id}>
              {s.id}: {s.status}; {s.failure_code}
            </p>
          ))}
          <h2>Webhook exceptions</h2>
          {exceptions.events.map((e) => (
            <div className="panel" key={e.id}>
              <p>
                {e.id}: {e.event_type}; {e.processing_status}; {e.last_error}
              </p>
              <button
                disabled={busy}
                onClick={() => reason(() => (r) => api.retryEvent(e.id, r))}
              >
                Retry verified event {e.id}
              </button>
            </div>
          ))}
          <h2>Unknown provider attempts</h2>
          {exceptions.attempts.map((a) => (
            <p key={a.id}>
              Attempt {a.id}: {a.status}
            </p>
          ))}
        </>
      ) : null}
      {settings ? (
        <form
          method="post"
          key={settings.version}
          className="panel form"
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(
              new FormData(e.currentTarget),
            ) as Record<string, string>;
            void run(() =>
              api.saveSettings({
                version: settings.version,
                max_items: Number(f.max_items),
                quote_ttl_seconds: Number(f.quote_ttl_seconds),
                max_total: f.max_total,
                checkout_enabled: f.checkout_enabled === "on",
                reason: f.reason,
              }),
            );
          }}
        >
          <h2>Sandbox settings</h2>
          <p>Live payments and native digital checkout are hard-disabled.</p>
          <label>
            Maximum cart lines
            <input
              name="max_items"
              type="number"
              min={1}
              max={50}
              defaultValue={settings.max_items}
            />
          </label>
          <label>
            Quote lifetime (seconds)
            <input
              name="quote_ttl_seconds"
              type="number"
              min={60}
              max={1800}
              defaultValue={settings.quote_ttl_seconds}
            />
          </label>
          <label>
            Maximum total
            <input name="max_total" defaultValue={settings.max_total} />
          </label>
          <label>
            <input
              name="checkout_enabled"
              type="checkbox"
              defaultChecked={settings.checkout_enabled}
            />
            Sandbox checkout enabled
          </label>
          <label>
            Settings change reason
            <textarea name="reason" required minLength={10} />
          </label>
          <button disabled={busy}>Save sandbox settings</button>
        </form>
      ) : null}
      {!id && ["orders", "payments", "refunds"].includes(view) ? (
        <div className="row">
          <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous page
          </button>
          <span>
            Page {page} of {last}
          </span>
          <button disabled={page >= last} onClick={() => setPage((p) => p + 1)}>
            Next page
          </button>
        </div>
      ) : null}
    </section>
  );
}
