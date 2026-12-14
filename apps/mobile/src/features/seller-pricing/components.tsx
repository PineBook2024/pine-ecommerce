import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ApiError,
  displayMoney,
  type PriceRevision,
  type PricingPromotion,
  type PriceRevisionInput,
  type PromotionInput,
} from "@books/api-client";
import { useAuth, api } from "@/services/api";
import { Button, styles } from "@/components/ui";
import { pricing } from "./api";
import { usePricingRefresh } from "./hooks";
const text = (e: unknown) =>
  e instanceof ApiError
    ? [e.message, ...Object.values(e.fields).flat()].join(" ")
    : e instanceof Error
      ? e.message
      : "Please retry.";
const utc = (value: string | null | undefined) =>
  value ? new Date(value).toISOString() : "Pending";
export function SellerPricing({
  bookId,
  initialTab = "prices",
}: {
  bookId?: number;
  initialTab?: string;
}) {
  const token = useAuth((s) => s.token),
    sellerId = useAuth((s) => s.sellerId);
  const client = useQueryClient();
  const [tab, setTab] = useState(initialTab),
    [page, setPage] = useState(1),
    [sku, setSku] = useState<number | null>(null),
    [editing, setEditing] = useState<PriceRevision | null>(null),
    [promoEdit, setPromoEdit] = useState<PricingPromotion | null>(null),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState("");
  const me = useQuery({
    queryKey: ["me", token],
    queryFn: () =>
      api<{
        data: {
          email_verified: boolean;
          sellers: { id: number; status: string; membership_status: string }[];
        };
      }>("auth/me"),
    enabled: !!token,
  });
  const allowed =
    !!me.data?.data.email_verified &&
    me.data.data.sellers.some(
      (s) =>
        (!sellerId || s.id === sellerId) &&
        s.status === "approved" &&
        s.membership_status === "active",
    );
  const skus = useQuery({
    queryKey: ["pricing-skus", token, sellerId, page, bookId],
    queryFn: () => pricing.skus(page, bookId),
    enabled: allowed && tab === "prices",
    staleTime: 15000,
  });
  const detail = useQuery({
    queryKey: ["pricing-detail", token, sellerId, sku],
    queryFn: () => pricing.prices(sku!),
    enabled: allowed && !!sku,
    staleTime: 15000,
  });
  const history = useQuery({
    queryKey: ["pricing-history", token, sellerId, page, status],
    queryFn: () =>
      pricing.revisions(
        new URLSearchParams({
          page: String(page),
          ...(status ? { status } : {}),
        }).toString(),
      ),
    enabled: allowed && tab === "history",
    staleTime: 15000,
  });
  const promos = useQuery({
    queryKey: ["pricing-promotions", token, sellerId, page],
    queryFn: () => pricing.promotions(false, page),
    enabled: allowed && tab === "promotions",
    staleTime: 15000,
  });
  const refresh = useCallback(async () => {
    await client.invalidateQueries({
      predicate: (q) => String(q.queryKey[0]).startsWith("pricing-"),
    });
  }, [client]);
  usePricingRefresh(refresh);
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setNotice("");
    try {
      await action();
      setEditing(null);
      setPromoEdit(null);
      setNotice("Saved. Publication requires approval and the effective time.");
    } catch (e) {
      setNotice(text(e));
    } finally {
      await refresh();
      setBusy(false);
    }
  }
  const loading =
    skus.isFetching ||
    detail.isFetching ||
    history.isFetching ||
    promos.isFetching;
  const last =
    tab === "prices"
      ? skus.data?.meta.last_page
      : tab === "history"
        ? history.data?.meta.last_page
        : promos.data?.meta.last_page;
  if (me.isLoading)
    return <ActivityIndicator accessibilityLabel="Loading seller access" />;
  if (!allowed)
    return (
      <View style={styles.page}>
        <Text style={styles.title}>Seller pricing</Text>
        <Text>
          Sign in with a verified, approved seller organization to manage
          prices.
        </Text>
      </View>
    );
  return (
    <ScrollView
      contentContainerStyle={styles.page}
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={() => void refresh()} />
      }
    >
      <Text style={styles.title}>Author pricing</Text>
      <Text style={styles.muted}>
        USD and CAD are independent. All dates use ISO 8601 UTC. Prices and
        promotions are display estimates.
      </Text>
      <View style={styles.row}>
        {["prices", "history", "promotions"].map((t) => (
          <Button
            key={t}
            title={t}
            onPress={() => {
              setTab(t);
              setPage(1);
              setNotice("");
            }}
          />
        ))}
      </View>
      {notice ? (
        <Text accessibilityLiveRegion="polite" style={styles.text}>
          {notice}
        </Text>
      ) : null}
      {[skus.error, detail.error, history.error, promos.error]
        .filter(Boolean)
        .map((e, i) => (
          <Text key={i} accessibilityRole="alert" style={styles.error}>
            {text(e)}
          </Text>
        ))}
      {tab === "prices" ? (
        <>
          {skus.data?.data.map((s) => (
            <View key={s.sku_id} style={styles.card}>
              <Text style={styles.heading}>{s.title}</Text>
              <Text>
                {s.edition_format.toUpperCase()} / SKU {s.sku_id} /{" "}
                {s.listing_status}
              </Text>
              <Button
                title={"Manage SKU " + s.sku_id}
                onPress={() => {
                  setSku(s.sku_id);
                  setEditing(null);
                }}
              />
            </View>
          ))}
          {detail.data ? (
            <View style={styles.card}>
              <Text style={styles.heading}>SKU {sku}: USD / CAD</Text>
              {(["USD", "CAD"] as const).map((c) => (
                <Text key={c}>
                  {displayMoney(
                    detail.data.data.prices.find(
                      (p) => p.active && p.currency === c,
                    )?.amount ?? null,
                    c,
                  )}
                </Text>
              ))}
              <PriceForm
                key={String(sku) + ":" + (editing?.id ?? "new")}
                editing={editing}
                busy={busy}
                version={detail.data.data.version}
                prices={detail.data.data.prices}
                save={(body) =>
                  void run(() =>
                    editing
                      ? pricing.edit(editing.id, body)
                      : pricing.create(sku!, body),
                  )
                }
              />
              <Text style={styles.heading}>Revision history</Text>
              {detail.data.data.revisions.map((r) => (
                <Revision
                  key={r.id}
                  r={r}
                  busy={busy}
                  edit={() => setEditing(r)}
                  submit={() => void run(() => pricing.submit(r.id, r.version))}
                />
              ))}
              <Text style={styles.heading}>Published history</Text>
              {detail.data.data.history.map((h) => (
                <Text key={h.id}>
                  {h.currency}: {h.previous_price ?? "Unavailable"} to{" "}
                  {h.current_price}; {utc(h.changed_at)}; {h.reason}
                </Text>
              ))}
            </View>
          ) : null}
        </>
      ) : null}
      {tab === "history" ? (
        <>
          <Field
            label="Status filter (blank for all)"
            value={status}
            change={(v) => {
              setStatus(v);
              setPage(1);
            }}
          />
          {history.data?.data.map((r) => (
            <Revision key={r.id} r={r} busy={busy} />
          ))}
        </>
      ) : null}
      {tab === "promotions" ? (
        <>
          <PromotionForm
            key={promoEdit?.id ?? "new"}
            editing={promoEdit}
            busy={busy}
            save={(body) =>
              void run(() => pricing.savePromotion(body, false, promoEdit?.id))
            }
          />
          {promos.data?.data.map((p) => (
            <View key={p.id} style={styles.card}>
              <Text style={styles.heading}>{p.name}</Text>
              <Text>
                {p.discount_type} {p.discount_value} {p.currency ?? "USD / CAD"}
                ; {p.status}; version {p.version}
              </Text>
              <Text>
                {utc(p.starts_at)} to {utc(p.ends_at)}
              </Text>
              <Text>
                Priority {p.priority ?? 0}; targets{" "}
                {p.targets
                  .map((t) => t.target_type + ":" + t.target_id)
                  .join(", ")}
              </Text>
              {p.coupon ? (
                <Text>
                  Coupon {p.coupon.normalized_code} / {p.coupon.status}; preview
                  only
                </Text>
              ) : null}
              {["draft", "paused"].includes(p.status) ? (
                <Button
                  title={"Edit promotion " + p.id}
                  disabled={busy}
                  onPress={() => setPromoEdit(p)}
                />
              ) : null}
              {!["expired", "cancelled"].includes(p.status) ? (
                <>
                  <Button
                    title="Pause promotion"
                    disabled={busy}
                    onPress={() =>
                      void run(() =>
                        pricing.promotionAction(
                          p.id,
                          p.version,
                          "Paused by seller from mobile",
                          "pause",
                        ),
                      )
                    }
                  />
                  <Button
                    title="Cancel promotion"
                    disabled={busy}
                    onPress={() =>
                      void run(() =>
                        pricing.promotionAction(
                          p.id,
                          p.version,
                          "Cancelled by seller from mobile",
                          "cancel",
                        ),
                      )
                    }
                  />
                </>
              ) : null}
            </View>
          ))}
        </>
      ) : null}
      <Button title="Refresh prices" onPress={() => void refresh()} />
      <View style={styles.row}>
        <Button
          title="Previous page"
          disabled={page <= 1}
          onPress={() => setPage((p) => p - 1)}
        />
        <Text>
          Page {page} of {last ?? 1}
        </Text>
        <Button
          title="Next page"
          disabled={page >= (last ?? 1)}
          onPress={() => setPage((p) => p + 1)}
        />
      </View>
    </ScrollView>
  );
}
function Field({
  label,
  value,
  change,
  numeric = false,
}: {
  label: string;
  value: string;
  change: (v: string) => void;
  numeric?: boolean;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.text}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        style={styles.input}
        autoCapitalize="none"
        value={value}
        onChangeText={change}
        keyboardType={numeric ? "decimal-pad" : "default"}
      />
    </View>
  );
}
function PriceForm({
  editing,
  version,
  prices,
  busy,
  save,
}: {
  editing: PriceRevision | null;
  version: number;
  prices: { currency: "USD" | "CAD"; amount: string; active: boolean }[];
  busy: boolean;
  save: (body: PriceRevisionInput) => void;
}) {
  const [currency, setCurrency] = useState<"USD" | "CAD">(
      editing?.currency ?? "USD",
    ),
    [amount, setAmount] = useState(editing?.proposed_amount ?? ""),
    [compare, setCompare] = useState(editing?.compare_at_amount ?? ""),
    [reason, setReason] = useState(editing?.justification ?? ""),
    [date, setDate] = useState(
      editing?.effective_at ? utc(editing.effective_at) : "",
    );
  return (
    <View style={styles.card}>
      <Text style={styles.heading}>
        {editing ? "Edit draft " + editing.id : "New price draft"}
      </Text>
      <Text>Currency: {currency}</Text>
      {!editing ? (
        <View style={styles.row}>
          {(["USD", "CAD"] as const).map((c) => (
            <Button key={c} title={c} onPress={() => setCurrency(c)} />
          ))}
        </View>
      ) : null}
      <Field label="Proposed price" value={amount} change={setAmount} numeric />
      <Field
        label="Compare-at price (optional; history required)"
        value={compare}
        change={setCompare}
        numeric
      />
      <Field
        label="Effective UTC time (optional; e.g. 2026-11-01T12:00:00Z)"
        value={date}
        change={setDate}
      />
      <Field label="Reason" value={reason} change={setReason} />
      <Text>
        Previous:{" "}
        {displayMoney(
          editing?.old_amount ??
            prices.find((p) => p.active && p.currency === currency)?.amount ??
            null,
          currency,
        )}
      </Text>
      <Button
        title="Save price draft"
        disabled={busy}
        onPress={() =>
          save({
            currency,
            proposed_amount: amount,
            compare_at_amount: compare || null,
            reason,
            version: editing?.version ?? version,
            effective_at: date || null,
            change_source: "mobile",
          })
        }
      />
    </View>
  );
}
function Revision({
  r,
  busy,
  edit,
  submit,
}: {
  r: PriceRevision;
  busy: boolean;
  edit?: () => void;
  submit?: () => void;
}) {
  return (
    <View style={styles.card}>
      <Text style={styles.heading}>
        Revision {r.id}: {r.status}
      </Text>
      <Text>
        SKU {r.sku_id}: {displayMoney(r.old_amount, r.currency)} to{" "}
        {displayMoney(r.proposed_amount, r.currency)}
      </Text>
      <Text>{r.justification}</Text>
      <Text>
        Effective {utc(r.effective_at)}; submitted {utc(r.submitted_at)};
        decided {utc(r.decided_at)}
      </Text>
      {r.decision_reason ? <Text>Decision: {r.decision_reason}</Text> : null}
      {r.status === "draft" && edit ? (
        <>
          <Button title={"Edit draft " + r.id} disabled={busy} onPress={edit} />
          <Button
            title={"Submit price revision " + r.id}
            disabled={busy}
            onPress={submit!}
          />
        </>
      ) : null}
    </View>
  );
}
function PromotionForm({
  editing,
  busy,
  save,
}: {
  editing: PricingPromotion | null;
  busy: boolean;
  save: (body: PromotionInput) => void;
}) {
  const [maxUses, setMaxUses] = useState(
      editing?.max_uses ? String(editing.max_uses) : "",
    ),
    [perCustomer, setPerCustomer] = useState(
      editing?.per_customer_limit ? String(editing.per_customer_limit) : "",
    );
  const [name, setName] = useState(editing?.name ?? ""),
    [kind, setKind] = useState<"percent_off" | "fixed_amount_off">(
      editing?.discount_type ?? "percent_off",
    ),
    [value, setValue] = useState(editing?.discount_value ?? ""),
    [currency, setCurrency] = useState(editing?.currency ?? ""),
    [start, setStart] = useState(
      editing?.starts_at ? utc(editing.starts_at) : "",
    ),
    [end, setEnd] = useState(editing?.ends_at ? utc(editing.ends_at) : ""),
    [minimum, setMinimum] = useState(editing?.min_price ?? ""),
    [maximum, setMaximum] = useState(editing?.max_discount ?? ""),
    [priority, setPriority] = useState(String(editing?.priority ?? 0)),
    [targets, setTargets] = useState(
      editing?.targets
        .map((t) => t.target_type + ":" + t.target_id)
        .join(",") ?? "",
    ),
    [coupon, setCoupon] = useState(editing?.coupon?.normalized_code ?? ""),
    [couponStatus, setCouponStatus] = useState(
      editing?.coupon?.status ?? "active",
    );
  return (
    <View style={styles.card}>
      <Text style={styles.heading}>
        {editing ? "Edit promotion " + editing.id : "New promotion draft"}
      </Text>
      <Field label="Promotion name" value={name} change={setName} />
      <Text>Discount type: {kind}</Text>
      <View style={styles.row}>
        <Button title="Percent off" onPress={() => setKind("percent_off")} />
        <Button
          title="Fixed amount off"
          onPress={() => setKind("fixed_amount_off")}
        />
      </View>
      <Field label="Discount value" value={value} change={setValue} numeric />
      <Field
        label="Currency (USD, CAD; blank for percentage in both)"
        value={currency}
        change={setCurrency}
      />
      <Field
        label="Minimum base price (optional)"
        value={minimum}
        change={setMinimum}
        numeric
      />
      <Field
        label="Maximum discount (optional)"
        value={maximum}
        change={setMaximum}
        numeric
      />
      <Field label="Starts at ISO UTC" value={start} change={setStart} />
      <Field label="Ends at ISO UTC" value={end} change={setEnd} />
      <Field label="Priority" value={priority} change={setPriority} numeric />
      <Field
        label="Targets (sku:ID, book:ID, category:ID, seller:ID)"
        value={targets}
        change={setTargets}
      />
      <Field label="Coupon code (optional)" value={coupon} change={setCoupon} />
      <Text>Coupon {couponStatus}</Text>
      <Button
        title={couponStatus === "active" ? "Disable coupon" : "Enable coupon"}
        onPress={() =>
          setCouponStatus((v) => (v === "active" ? "disabled" : "active"))
        }
      />
      <Field
        label="Maximum uses (optional; preview does not reserve)"
        value={maxUses}
        change={setMaxUses}
        numeric
      />
      <Field
        label="Per-customer limit (optional; signed-in preview only)"
        value={perCustomer}
        change={setPerCustomer}
        numeric
      />
      <Text>
        Nonstackable. Admin approval required; usage limits and redemption are
        deferred.
      </Text>
      <Button
        title="Save promotion draft"
        disabled={busy}
        onPress={() =>
          save({
            name,
            discount_type: kind,
            discount_value: value,
            currency: (currency || null) as "USD" | "CAD" | null,
            min_price: minimum || null,
            max_discount: maximum || null,
            starts_at: start,
            ends_at: end,
            max_uses: maxUses ? Number(maxUses) : null,
            per_customer_limit: perCustomer ? Number(perCustomer) : null,
            priority: Number(priority),
            stacking_rule: "none",
            targets: targets.split(",").map((t) => {
              const [type, id] = t.trim().split(":");
              return {
                target_type: type as "sku" | "book" | "category" | "seller",
                target_id: Number(id),
              };
            }),
            coupon_code: coupon || null,
            coupon_status: couponStatus as "active" | "disabled",
            ...(editing ? { version: editing.version } : {}),
          })
        }
      />
    </View>
  );
}

export function ListingPricing({ listing }: { listing: number }) {
  const token = useAuth((s) => s.token);
  const q = useQuery({
    queryKey: ["pricing-listing", token, listing],
    queryFn: () =>
      api<{ data: { book: { id: number } } }>("seller/books/" + listing),
    enabled: !!token,
  });
  if (q.isLoading)
    return <ActivityIndicator accessibilityLabel="Loading book pricing" />;
  if (!q.data)
    return (
      <View style={styles.page}>
        <Text>Book pricing is unavailable.</Text>
        <Button title="Retry" onPress={() => void q.refetch()} />
      </View>
    );
  return <SellerPricing bookId={q.data.data.book.id} />;
}
