"use client";
import { RecordTable } from "@/components/ui/data-table";
import {
  RecordDetails,
  RecordManager,
} from "@/components/admin/record-details";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ApiError,
  request,
  pricingClient,
  displayMoney,
  type PricingSku,
  type SellerSkuPrices,
  type PriceRevision,
  type PricingPromotion,
  type PricingPolicy,
  type PricingAudit,
  type PromotionInput,
} from "@books/api-client";
import { Button } from "@/components/ui/button";
const pricing = pricingClient(<T,>(path: string, options?: RequestInit) =>
  request<T>("/api", path, options),
);
const message = (e: unknown) =>
  e instanceof ApiError
    ? [e.message, ...Object.values(e.fields).flat()].join(" ")
    : e instanceof Error
      ? e.message
      : "Please retry.";
const utc = (s: string | null | undefined) =>
  s ? new Date(s).toISOString() : "Pending";
function input(form: HTMLFormElement) {
  return Object.fromEntries(new FormData(form).entries()) as Record<
    string,
    string
  >;
}
export function PricingWorkspace({
  admin = false,
  bookId,
}: {
  admin?: boolean;
  bookId?: number;
}) {
  const [tab, setTab] = useState("prices"),
    [page, setPage] = useState(1),
    [last, setLast] = useState(1),
    [status, setStatus] = useState(admin ? "submitted" : ""),
    [currency, setCurrency] = useState("");
  const [skus, setSkus] = useState<PricingSku[]>([]),
    [sku, setSku] = useState<number | null>(null),
    [detail, setDetail] = useState<SellerSkuPrices | null>(null),
    [revisions, setRevisions] = useState<PriceRevision[]>([]),
    [promotions, setPromotions] = useState<PricingPromotion[]>([]),
    [policies, setPolicies] = useState<PricingPolicy[]>([]),
    [audit, setAudit] = useState<PricingAudit[]>([]),
    [editing, setEditing] = useState<PriceRevision | null>(null),
    [promoEdit, setPromoEdit] = useState<PricingPromotion | null>(null);
  const [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    await Promise.resolve();
    setLoading(true);
    try {
      if (tab === "promotions") {
        const p = await pricing.promotions(admin, page);
        setPromotions(p.data);
        setLast(p.meta.last_page);
      } else if (tab === "policies") {
        setPolicies((await pricing.policies()).data);
        setLast(1);
      } else if (tab === "audit") {
        const p = await pricing.audit("page=" + page);
        setAudit(p.data);
        setLast(p.meta.last_page);
      } else if (admin || tab === "history") {
        const p = await pricing.revisions(
          new URLSearchParams({
            page: String(page),
            ...(status ? { status } : {}),
            ...(currency ? { currency } : {}),
          }).toString(),
          admin,
        );
        setRevisions(p.data);
        setLast(p.meta.last_page);
      } else {
        const p = await pricing.skus(page, bookId);
        setSkus(p.data);
        setLast(p.meta.last_page);
        if (sku) {
          setDetail((await pricing.prices(sku)).data);
        }
      }
    } catch (e) {
      setNotice(message(e));
    } finally {
      setLoading(false);
    }
  }, [admin, tab, page, status, currency, sku, bookId]);
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) return load();
    });
    return () => {
      active = false;
    };
  }, [load]);
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") void load();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setNotice("");
    try {
      await action();
      setEditing(null);
      setPromoEdit(null);
      setNotice(
        "Saved. Public prices change only after approval and the effective time.",
      );
    } catch (e) {
      setNotice(message(e));
    } finally {
      await load();
      setBusy(false);
    }
  }
  const decision = (r: PriceRevision, action: "approve" | "reject") => {
    const reason = window.prompt("Review reason (at least 5 characters)");
    if (reason) void run(() => pricing.decide(r.id, r.version, reason, action));
  };
  const promotionCard = (p: PricingPromotion) => (
    <article className="panel stack" key={p.id}>
      <h2>{p.name}</h2>
      <p>
        {p.discount_type} {p.discount_value} {p.currency ?? "USD / CAD"} /{" "}
        {p.status} / version {p.version}
      </p>
      <p>
        {utc(p.starts_at)} to {utc(p.ends_at)}; priority {p.priority ?? 0};
        stacking {p.stacking_rule ?? "none"}
      </p>
      <p>
        Targets:{" "}
        {p.targets.map((t) => t.target_type + ":" + t.target_id).join(", ")}
      </p>
      {p.coupon ? (
        <p>
          Coupon: {p.coupon.normalized_code} ({p.coupon.status}) / preview only
        </p>
      ) : null}
      <div className="row">
        {["draft", "paused"].includes(p.status) ? (
          <Button
            disabled={busy}
            onClick={(event) => {
              event.currentTarget.closest<HTMLDialogElement>("dialog")?.close();
              setPromoEdit(p);
              if (admin) window.scrollTo({ top: 0 });
            }}
          >
            Edit promotion {p.id}
          </Button>
        ) : null}
        {admin && p.status === "draft" ? (
          <Button
            disabled={busy}
            onClick={() => {
              const reason = window.prompt("Approval reason");
              if (reason)
                void run(() =>
                  pricing.promotionAction(
                    p.id,
                    p.version,
                    reason,
                    "approve",
                    true,
                  ),
                );
            }}
          >
            Approve promotion
          </Button>
        ) : null}
        {!["expired", "cancelled"].includes(p.status)
          ? ["pause", "cancel"].map((a) => (
              <Button
                key={a}
                disabled={busy}
                variant="outline"
                onClick={() => {
                  const reason = window.prompt(a + " reason");
                  if (reason)
                    void run(() =>
                      pricing.promotionAction(
                        p.id,
                        p.version,
                        reason,
                        a as "pause" | "cancel",
                        admin,
                      ),
                    );
                }}
              >
                {a} promotion
              </Button>
            ))
          : null}
      </div>
    </article>
  );
  return (
    <section className="stack">
      <h1>{admin ? "Pricing moderation" : "Author pricing"}</h1>
      <p className="muted">
        USD and CAD are independent prices. All times are UTC. These prices and
        discounts are display estimates.
      </p>
      <nav aria-label="Pricing sections" className="row">
        {[
          "prices",
          "history",
          "promotions",
          ...(admin ? ["policies", "audit"] : []),
        ].map((t) => (
          <Button
            key={t}
            variant="outline"
            onClick={() => {
              setTab(t);
              setPage(1);
              setNotice("");
            }}
          >
            {t}
          </Button>
        ))}
        <Button variant="outline" onClick={() => void load()}>
          Refresh prices
        </Button>
      </nav>
      {notice ? (
        <p role="status" className="notice">
          {notice}
        </p>
      ) : null}
      {loading ? <p role="status">Refreshing pricing...</p> : null}
      {(admin || tab === "history") && ["prices", "history"].includes(tab) ? (
        <div className="row">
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
              {[
                "draft",
                "submitted",
                "scheduled",
                "active",
                "superseded",
                "rejected",
                "cancelled",
              ].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Currency
            <select
              value={currency}
              onChange={(e) => {
                setCurrency(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All</option>
              <option>USD</option>
              <option>CAD</option>
            </select>
          </label>
        </div>
      ) : null}
      {!admin && tab === "prices" ? (
        <>
          <RecordTable
            title="Book Pricing"
            data={skus as unknown as Record<string, unknown>[]}
            keys={["title", "edition_format", "sku_id", "listing_status"]}
            renderActions={(row) => (
              <Button
                onClick={() => {
                  setSku(Number(row.sku_id));
                  setDetail(null);
                  setEditing(null);
                }}
              >
                Manage SKU {String(row.sku_id)}
              </Button>
            )}
          />
          {!skus.length && !loading ? (
            <p>No seller SKUs yet. Add an edition in Books first.</p>
          ) : null}
          {detail ? (
            <section className="panel stack">
              <h2>SKU {detail.sku_id}: USD / CAD</h2>
              {(["USD", "CAD"] as const).map((c) => {
                const p = detail.prices.find(
                  (p) => p.active && p.currency === c,
                );
                return (
                  <p key={c}>
                    {displayMoney(p?.amount ?? null, c)}
                    {p
                      ? " / published version " + p.version
                      : " / no currency fallback"}
                  </p>
                );
              })}
              <form
                method="post"
                className="form"
                key={String(detail.sku_id) + ":" + (editing?.id ?? "new")}
                onSubmit={(e: FormEvent<HTMLFormElement>) => {
                  e.preventDefault();
                  const f = input(e.currentTarget);
                  void run(() => {
                    const body = {
                      currency: f.currency as "USD" | "CAD",
                      proposed_amount: f.proposed_amount,
                      compare_at_amount: f.compare_at_amount || null,
                      reason: f.reason,
                      version: editing?.version ?? detail.version,
                      effective_at: f.effective_at
                        ? new Date(f.effective_at + "Z").toISOString()
                        : null,
                      change_source: "web" as const,
                    };
                    return editing
                      ? pricing.edit(editing.id, body)
                      : pricing.create(detail.sku_id, body);
                  });
                }}
              >
                <h3>
                  {editing ? "Edit draft " + editing.id : "New price draft"}
                </h3>
                <label>
                  Currency
                  <select
                    name="currency"
                    defaultValue={editing?.currency ?? "USD"}
                    disabled={!!editing}
                  >
                    {["USD", "CAD"].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                {editing ? (
                  <input
                    type="hidden"
                    name="currency"
                    value={editing.currency}
                  />
                ) : null}
                <label>
                  Proposed price
                  <input
                    name="proposed_amount"
                    inputMode="decimal"
                    required
                    pattern="[0-9]{1,8}([.][0-9]{1,2})?"
                    defaultValue={editing?.proposed_amount}
                  />
                </label>
                <label>
                  Compare-at price (optional; published history required)
                  <input
                    name="compare_at_amount"
                    inputMode="decimal"
                    defaultValue={editing?.compare_at_amount ?? ""}
                  />
                </label>
                <label>
                  Effective time (UTC; blank activates on approval)
                  <input
                    name="effective_at"
                    type="datetime-local"
                    defaultValue={
                      editing?.effective_at
                        ? new Date(editing.effective_at)
                            .toISOString()
                            .slice(0, 16)
                        : ""
                    }
                  />
                </label>
                <label>
                  Reason
                  <textarea
                    name="reason"
                    required
                    minLength={5}
                    maxLength={2000}
                    defaultValue={editing?.justification}
                  />
                </label>
                <Button disabled={busy}>Save price draft</Button>
                {editing ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setEditing(null)}
                  >
                    Cancel editing
                  </Button>
                ) : null}
              </form>
              <h3>Revision history</h3>
              {detail.revisions.map((r) => (
                <RevisionCard
                  key={r.id}
                  r={r}
                  busy={busy}
                  onEdit={() => setEditing(r)}
                  onSubmit={() =>
                    void run(() => pricing.submit(r.id, r.version))
                  }
                />
              ))}
              <h3>Published price history</h3>
              {detail.history.map((h) => (
                <p key={h.id}>
                  {h.currency} {h.previous_price ?? "Unavailable"} to{" "}
                  {h.current_price} / {utc(h.changed_at)} / {h.reason}
                </p>
              ))}
            </section>
          ) : null}
        </>
      ) : null}
      {(admin || tab === "history") && ["prices", "history"].includes(tab) ? (
        <div className="stack">
          {admin ? (
            <RecordTable
              title="Price revisions"
              data={revisions as unknown as Record<string, unknown>[]}
              renderActions={(_, index) => {
                const r = revisions[index];
                return (
                  <RecordManager
                    feedback={notice}
                    title={`price revision ${r.id}`}
                  >
                    <RevisionCard
                      r={r}
                      busy={busy}
                      admin
                      onApprove={() => decision(r, "approve")}
                      onReject={() => decision(r, "reject")}
                    />
                  </RecordManager>
                );
              }}
            />
          ) : (
            revisions.map((r) => (
              <RevisionCard
                key={r.id}
                r={r}
                busy={busy}
                admin={admin}
                onApprove={() => decision(r, "approve")}
                onReject={() => decision(r, "reject")}
              />
            ))
          )}
          {!revisions.length && !loading ? (
            <p>No matching price revisions.</p>
          ) : null}
        </div>
      ) : null}
      {tab === "promotions" ? (
        <>
          <PromotionForm
            key={promoEdit?.id ?? "new"}
            editing={promoEdit}
            admin={admin}
            busy={busy}
            save={(body) =>
              void run(() => pricing.savePromotion(body, admin, promoEdit?.id))
            }
          />
          {admin ? (
            <RecordTable
              title="Promotions"
              data={promotions as unknown as Record<string, unknown>[]}
              renderActions={(_, index) => (
                <RecordManager
                  feedback={notice}
                  title={`promotion ${promotions[index].id}`}
                >
                  {promotionCard(promotions[index])}
                </RecordManager>
              )}
            />
          ) : (
            promotions.map(promotionCard)
          )}
        </>
      ) : null}
      {tab === "policies"
        ? policies.map((p) => (
            <form
              method="post"
              key={p.id + ":" + p.version}
              className="panel form"
              onSubmit={(e) => {
                e.preventDefault();
                const f = input(e.currentTarget);
                void run(() =>
                  pricing.policy(p.id, {
                    version: p.version,
                    min_price: f.min_price || null,
                    max_price: f.max_price || null,
                    approval_required: true,
                    effective_from: new Date(
                      f.effective_from + "Z",
                    ).toISOString(),
                    effective_to: f.effective_to
                      ? new Date(f.effective_to + "Z").toISOString()
                      : null,
                    reason: f.reason,
                  }),
                );
              }}
            >
              <h2>
                {p.currency} policy {p.id}
              </h2>
              <p>
                Approval required. Scope: {p.scope}; version {p.version}
              </p>
              <label>
                Minimum price
                <input name="min_price" defaultValue={p.min_price ?? ""} />
              </label>
              <label>
                Maximum price
                <input name="max_price" defaultValue={p.max_price ?? ""} />
              </label>
              <label>
                Effective from UTC
                <input
                  type="datetime-local"
                  name="effective_from"
                  required
                  defaultValue={new Date(p.effective_from)
                    .toISOString()
                    .slice(0, 16)}
                />
              </label>
              <label>
                Effective until UTC
                <input
                  type="datetime-local"
                  name="effective_to"
                  defaultValue={
                    p.effective_to
                      ? new Date(p.effective_to).toISOString().slice(0, 16)
                      : ""
                  }
                />
              </label>
              <label>
                Policy change reason
                <textarea name="reason" minLength={5} required />
              </label>
              <Button disabled={busy}>Save policy</Button>
            </form>
          ))
        : null}
      {tab === "audit"
        ? audit.map((a) => (
            <article className="panel" key={a.id}>
              <h2>{a.event_type}</h2>
              <p>
                SKU {a.sku_id ?? "campaign"} / actor {a.actor_id ?? "scheduler"}{" "}
                / {utc(a.occurred_at)}
              </p>
              <p>Request {a.request_id ?? "background"}</p>
              <RecordDetails
                value={
                  typeof a.payload_summary === "string"
                    ? { summary: a.payload_summary }
                    : a.payload_summary
                }
              />
            </article>
          ))
        : null}
      <div className="row">
        <Button
          variant="outline"
          disabled={page <= 1 || loading}
          onClick={() => setPage((p) => p - 1)}
        >
          Previous page
        </Button>
        <span>
          Page {page} of {last}
        </span>
        <Button
          variant="outline"
          disabled={page >= last || loading}
          onClick={() => setPage((p) => p + 1)}
        >
          Next page
        </Button>
      </div>
    </section>
  );
}
function RevisionCard({
  r,
  busy,
  admin = false,
  onEdit,
  onSubmit,
  onApprove,
  onReject,
}: {
  r: PriceRevision;
  busy: boolean;
  admin?: boolean;
  onEdit?: () => void;
  onSubmit?: () => void;
  onApprove?: () => void;
  onReject?: () => void;
}) {
  return (
    <article className="panel stack">
      <h3>
        Revision {r.id}: {r.status}
      </h3>
      <p>
        {r.seller_name} {r.title} / SKU {r.sku_id} {r.edition_format}
      </p>
      <p>
        {displayMoney(r.old_amount, r.currency)} to{" "}
        {displayMoney(r.proposed_amount, r.currency)}
      </p>
      <p>{r.justification}</p>
      <p>
        Effective {utc(r.effective_at)} / Submitted {utc(r.submitted_at)} /
        Decided {utc(r.decided_at)}
      </p>
      {r.decision_reason ? <p>Decision: {r.decision_reason}</p> : null}
      {r.policy_issues?.length ? (
        <p role="alert">{r.policy_issues.join(" ")}</p>
      ) : null}
      <div className="row">
        {!admin && r.status === "draft" && onEdit ? (
          <>
            <Button disabled={busy} onClick={onEdit}>
              Edit draft {r.id}
            </Button>
            <Button disabled={busy} onClick={onSubmit}>
              Submit price revision {r.id}
            </Button>
          </>
        ) : null}
        {admin && r.status === "submitted" ? (
          <>
            <Button disabled={busy} onClick={onApprove}>
              Approve revision {r.id}
            </Button>
            <Button disabled={busy} variant="outline" onClick={onReject}>
              Reject revision {r.id}
            </Button>
          </>
        ) : null}
      </div>
    </article>
  );
}
function PromotionForm({
  editing,
  admin,
  busy,
  save,
}: {
  editing: PricingPromotion | null;
  admin: boolean;
  busy: boolean;
  save: (body: PromotionInput) => void;
}) {
  return (
    <form
      method="post"
      className="panel form"
      onSubmit={(e) => {
        e.preventDefault();
        const f = input(e.currentTarget);
        const targets = f.targets.split(",").map((v) => {
          const [type, id] = v.trim().split(":");
          return {
            target_type: type as "sku" | "book" | "category" | "seller",
            target_id: Number(id),
          };
        });
        save({
          name: f.name,
          discount_type: f.discount_type as "percent_off" | "fixed_amount_off",
          discount_value: f.discount_value,
          currency: (f.currency || null) as "USD" | "CAD" | null,
          min_price: f.min_price || null,
          max_discount: f.max_discount || null,
          starts_at: new Date(f.starts_at + "Z").toISOString(),
          ends_at: new Date(f.ends_at + "Z").toISOString(),
          max_uses: f.max_uses ? Number(f.max_uses) : null,
          per_customer_limit: f.per_customer_limit
            ? Number(f.per_customer_limit)
            : null,
          priority: Number(f.priority),
          stacking_rule: f.stacking_rule as "none" | "stack",
          targets,
          coupon_code: f.coupon_code || null,
          coupon_status: f.coupon_status as "active" | "disabled",
          ...(editing ? { version: editing.version } : {}),
        });
      }}
    >
      <h2>
        {editing ? "Edit promotion " + editing.id : "New promotion draft"}
      </h2>
      <label>
        Name
        <input name="name" required defaultValue={editing?.name} />
      </label>
      <label>
        Discount type
        <select
          name="discount_type"
          defaultValue={editing?.discount_type ?? "percent_off"}
        >
          <option value="percent_off">Percent off</option>
          <option value="fixed_amount_off">Fixed amount off</option>
        </select>
      </label>
      <label>
        Discount value
        <input
          name="discount_value"
          required
          inputMode="decimal"
          defaultValue={editing?.discount_value}
        />
      </label>
      <label>
        Currency
        <select name="currency" defaultValue={editing?.currency ?? ""}>
          <option value="">Both (percentage only)</option>
          <option>USD</option>
          <option>CAD</option>
        </select>
      </label>
      <label>
        Minimum base price
        <input name="min_price" defaultValue={editing?.min_price ?? ""} />
      </label>
      <label>
        Maximum discount
        <input name="max_discount" defaultValue={editing?.max_discount ?? ""} />
      </label>
      <label>
        Starts at UTC
        <input
          name="starts_at"
          type="datetime-local"
          required
          defaultValue={
            editing?.starts_at
              ? new Date(editing.starts_at).toISOString().slice(0, 16)
              : ""
          }
        />
      </label>
      <label>
        Ends at UTC
        <input
          name="ends_at"
          type="datetime-local"
          required
          defaultValue={
            editing?.ends_at
              ? new Date(editing.ends_at).toISOString().slice(0, 16)
              : ""
          }
        />
      </label>
      <label>
        Priority
        <input
          name="priority"
          type="number"
          min={0}
          max={1000}
          defaultValue={editing?.priority ?? 0}
        />
      </label>
      <label>
        Maximum uses (optional; preview does not reserve uses)
        <input
          name="max_uses"
          type="number"
          min={1}
          defaultValue={editing?.max_uses ?? ""}
        />
      </label>
      <label>
        Per-customer limit (optional; requires signed-in preview)
        <input
          name="per_customer_limit"
          type="number"
          min={1}
          defaultValue={editing?.per_customer_limit ?? ""}
        />
      </label>
      <label>
        Stacking
        <select
          name="stacking_rule"
          defaultValue={editing?.stacking_rule ?? "none"}
        >
          <option value="none">None</option>
          {admin ? (
            <option value="stack">Explicitly allow stacking</option>
          ) : null}
        </select>
      </label>
      <label>
        Targets (comma-separated sku:ID, book:ID, category:ID, seller:ID)
        <input
          name="targets"
          required
          defaultValue={editing?.targets
            .map((t) => t.target_type + ":" + t.target_id)
            .join(", ")}
        />
      </label>
      <label>
        Coupon code (optional)
        <input
          name="coupon_code"
          defaultValue={editing?.coupon?.normalized_code ?? ""}
        />
      </label>
      <label>
        Coupon status
        <select
          name="coupon_status"
          defaultValue={editing?.coupon?.status ?? "active"}
        >
          <option value="active">Active</option>
          <option value="disabled">Disabled</option>
        </select>
      </label>
      <p>
        Approval required. Usage counts are read-only. Preview never reserves or
        redeems a coupon.
      </p>
      <Button disabled={busy}>Save promotion draft</Button>
    </form>
  );
}
