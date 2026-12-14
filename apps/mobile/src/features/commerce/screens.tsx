import { useCallback, useState } from "react";
import { OrderDelivery } from "@/features/fulfillment/screens";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Link, router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  commerceClient,
  displayMoney,
  ApiError,
  type CommerceQuote,
  type CommerceSession,
} from "@books/api-client";
import { api, useAuth, usePreferences } from "@/services/api";
import { Button, styles } from "@/components/ui";
import { usePricingRefresh } from "@/features/seller-pricing/hooks";
const commerce = commerceClient(api);
const error = (e: unknown) =>
  e instanceof ApiError
    ? [e.message, ...Object.values(e.fields).flat()].join(" ")
    : e instanceof Error
      ? e.message
      : "Please retry.";
function Field({
  label,
  value,
  change,
}: {
  label: string;
  value: string;
  change: (s: string) => void;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        style={styles.input}
        value={value}
        onChangeText={change}
        autoCapitalize="none"
      />
    </View>
  );
}
function newKey() {
  return (
    "mobile-" +
    Date.now() +
    "-" +
    Math.random().toString(36).slice(2) +
    "-" +
    Math.random().toString(36).slice(2)
  );
}
export function CommerceScreen({
  path,
  seller = false,
}: {
  path: string[];
  seller?: boolean;
}) {
  const [view = "cart", id] = path;
  const params = useLocalSearchParams<{
    session_id?: string;
    coupon?: string;
  }>();
  const currency = usePreferences((s) => s.currency),
    market = usePreferences((s) => s.territory),
    setCurrency = usePreferences((s) => s.setCurrency),
    setMarket = usePreferences((s) => s.setTerritory);
  const token = useAuth((s) => s.token),
    sellerId = useAuth((s) => s.sellerId);
  const client = useQueryClient();
  const [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [quote, setQuote] = useState<CommerceQuote | null>(null),
    [session, setSession] = useState<CommerceSession | null>(null),
    [key, setKey] = useState(newKey),
    [page, setPage] = useState(1),
    [filter, setFilter] = useState(""),
    [fields, setFields] = useState<Record<string, string>>({
      coupon: params.coupon ?? "",
    });
  const cart = useQuery({
    queryKey: ["commerce-cart", token, currency, market],
    queryFn: () => commerce.cart(currency, market),
    enabled: view === "cart",
    staleTime: 5000,
  });
  const orders = useQuery({
    queryKey: ["commerce-orders", token, sellerId, seller, id, page, filter],
    queryFn: () =>
      id
        ? commerce
            .order(Number(id), seller ? "seller" : "customer")
            .then((r) => ({
              data: [r.data],
              meta: { current_page: 1, last_page: 1, total: 1 },
            }))
        : commerce.orders(
            seller ? "seller" : "customer",
            new URLSearchParams({
              page: String(page),
              ...(filter ? { status: filter } : {}),
            }).toString(),
          ),
    enabled: !!token && view === "orders",
    staleTime: 5000,
  });
  const status = useQuery({
    queryKey: ["commerce-session", token, params.session_id],
    queryFn: () => commerce.status(params.session_id!),
    enabled: !!token && view === "checkout" && !!params.session_id,
    refetchInterval: 5000,
  });
  const refresh = useCallback(async () => {
    await client.invalidateQueries({
      predicate: (q) => String(q.queryKey[0]).startsWith("commerce-"),
    });
  }, [client]);
  usePricingRefresh(refresh);
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setNotice("");
    try {
      await action();
      await refresh();
    } catch (e) {
      setNotice(error(e));
      await refresh();
    } finally {
      setBusy(false);
    }
  }
  const set = (name: string, value: string) =>
    setFields((old) => ({ ...old, [name]: value }));
  const current = status.data?.data ?? session;
  const paid =
    current &&
    ["succeeded", "partially_refunded", "refunded"].includes(
      current.payment_status,
    );
  return (
    <ScrollView
      contentContainerStyle={styles.page}
      refreshControl={
        <RefreshControl
          refreshing={cart.isFetching || orders.isFetching || status.isFetching}
          onRefresh={() => void refresh()}
        />
      }
    >
      <Text style={styles.title}>
        {seller ? "Seller " : ""}
        {view}
      </Text>
      <Text style={styles.muted}>
        Sandbox only. Provider-confirmed status is authoritative. Fulfillment
        and payouts remain deferred.
      </Text>
      {notice ? (
        <Text accessibilityLiveRegion="polite" style={styles.text}>
          {notice}
        </Text>
      ) : null}
      {[cart.error, orders.error, status.error].filter(Boolean).map((e, i) => (
        <Text key={i} accessibilityRole="alert" style={styles.error}>
          {error(e)}
        </Text>
      ))}
      {view === "cart" ? (
        <>
          <View style={styles.row}>
            {(["USD", "CAD"] as const).map((c) => (
              <Button
                key={c}
                title={c}
                onPress={() => {
                  setCurrency(c);
                  setMarket(c === "CAD" ? "CA" : "US");
                }}
              />
            ))}
          </View>
          {cart.isLoading ? (
            <ActivityIndicator accessibilityLabel="Loading cart" />
          ) : null}
          {cart.data?.data.items.map((i) => (
            <View key={i.id} style={styles.card}>
              <Text style={styles.heading}>{i.title}</Text>
              <Text>
                {i.seller} / {i.edition_format} /{" "}
                {displayMoney(i.unit_price, currency)}
              </Text>
              <Text>
                {i.available
                  ? "Available"
                  : "Unavailable; remove before checkout"}
                ; version {i.price_version}
              </Text>
              <Field
                label={"Quantity for " + i.title}
                value={fields["qty" + i.id] ?? String(i.quantity)}
                change={(v) => set("qty" + i.id, v)}
              />
              <Button
                title={"Update quantity for " + i.title}
                disabled={busy}
                onPress={() =>
                  void run(() =>
                    commerce.item(i.id, {
                      currency,
                      market,
                      quantity: Number(fields["qty" + i.id] ?? i.quantity),
                      version: cart.data.data.version,
                    }),
                  )
                }
              />
              <Button
                title={"Remove " + i.title}
                disabled={busy}
                onPress={() =>
                  void run(() =>
                    commerce.item(
                      i.id,
                      { currency, market, version: cart.data.data.version },
                      true,
                    ),
                  )
                }
              />
            </View>
          ))}
          <Button
            title="Merge guest bag after sign in"
            disabled={!token || busy}
            onPress={() => void run(() => commerce.merge(currency, market))}
          />
          <Link href="/shop/checkout">Review checkout</Link>
          <Link href="/login">Sign in to place an order</Link>
        </>
      ) : null}
      {view === "checkout" && !params.session_id ? (
        <>
          <Text>
            Currency {currency}; market {market}. Native digital and mixed carts
            are blocked server-side.
          </Text>
          {[
            ["recipient", "Recipient (print only)"],
            ["line1", "Street address"],
            ["city", "City"],
            ["region", "State / province"],
            ["postal_code", "Postal code"],
            ["coupon", "Coupon code"],
          ].map(([name, label]) => (
            <Field
              key={name}
              label={label}
              value={fields[name] ?? ""}
              change={(v) => set(name, v)}
            />
          ))}
          <Button
            title="Review totals"
            disabled={busy}
            onPress={() =>
              void run(async () => {
                setQuote(null);
                setSession(null);
                const address = fields.recipient
                  ? {
                      recipient: fields.recipient,
                      line1: fields.line1,
                      city: fields.city,
                      region: fields.region,
                      postal_code: fields.postal_code,
                      country: market,
                    }
                  : undefined;
                setQuote(
                  (
                    await commerce.quote({
                      currency,
                      market,
                      channel: "native",
                      coupon: fields.coupon || undefined,
                      address,
                      billing_location: {
                        country: market,
                        region: fields.region,
                        postal_code: fields.postal_code,
                      },
                    })
                  ).data,
                );
                setKey(newKey());
              })
            }
          />
          {quote ? (
            <View style={styles.card}>
              <Text style={styles.heading}>Confirm server totals</Text>
              <Text>
                Expires {new Date(quote.expires_at).toISOString()}; provisional
                test tax/shipping.
              </Text>
              {quote.items.map((i) => (
                <Text key={i.sku_id}>
                  {i.title} / {i.seller} / quantity {i.quantity}:{" "}
                  {displayMoney(i.item_total, currency)} including tax {i.taxes}
                  , shipping {i.shipping}, discount {i.discounts}
                </Text>
              ))}
              {["subtotal", "discounts", "taxes", "shipping", "total"].map(
                (k) => (
                  <Text key={k}>
                    {k}: {displayMoney(quote[k as "total"], currency)}
                  </Text>
                ),
              )}
              {quote.policy_requirements.map((p) => (
                <Text key={p} style={styles.error}>
                  {p}
                </Text>
              ))}
              <Button
                title="Confirm totals and create checkout"
                disabled={
                  busy || !token || !quote.payment_channels_allowed.length
                }
                onPress={() =>
                  void run(async () => {
                    const result = (await commerce.start(quote.quote_id, key))
                      .data;
                    setSession(result);
                    router.push(
                      ("/shop/checkout/payment?session_id=" +
                        result.id) as "/shop/checkout",
                    );
                  })
                }
              />
            </View>
          ) : null}
        </>
      ) : null}
      {view === "checkout" && params.session_id ? (
        <View style={styles.card}>
          <Text style={styles.heading}>
            {paid ? "Payment verified" : "Awaiting verified payment state"}
          </Text>
          <Text>
            {current?.status} / {current?.payment_status} /{" "}
            {current?.failure_code}
          </Text>
          <Text>A deep link or browser close is not proof of payment.</Text>
          {!paid &&
          current &&
          ["quoted", "payment_pending"].includes(current.status) &&
          id !== "result" ? (
            <Button
              title="Open Stripe sandbox payment"
              disabled={busy}
              onPress={() =>
                void run(async () => {
                  const p = (await commerce.payment(current.id)).data;
                  if (p.hosted_url) {
                    const url = new URL(p.hosted_url);
                    if (
                      url.protocol !== "https:" ||
                      url.hostname !== "checkout.stripe.com"
                    )
                      throw Error("Unexpected payment URL");
                    await WebBrowser.openBrowserAsync(p.hosted_url);
                  }
                  await refresh();
                })
              }
            />
          ) : null}
          {current ? (
            <>
              <Button
                title="Check payment status"
                onPress={() => void refresh()}
              />
              {!paid ? (
                <Button
                  title="Cancel unpaid checkout"
                  disabled={busy}
                  onPress={() => void run(() => commerce.cancel(current.id))}
                />
              ) : null}
              <Link
                href={("/shop/orders/" + current.order_id) as "/shop/orders"}
              >
                View order
              </Link>
            </>
          ) : null}
        </View>
      ) : null}
      {view === "orders" ? (
        <>
          <Field
            label="Order status filter"
            value={filter}
            change={(v) => {
              setFilter(v);
              setPage(1);
            }}
          />
          {orders.data?.data.map((o) => (
            <View key={o.id} style={styles.card}>
              <Link
                href={
                  ((seller ? "/seller/orders/" : "/shop/orders/") +
                    o.id) as "/shop/orders"
                }
              >
                {o.order_number}
              </Link>
              <Text>
                {o.status} / payment {o.payment_status} /{" "}
                {displayMoney(o.seller_total ?? o.total ?? null, o.currency)}
              </Text>
              {o.status === "pending_payment" && !seller ? (
                <Link
                  href={
                    ("/shop/checkout/payment?session_id=" +
                      o.checkout_session_id) as "/shop/checkout"
                  }
                >
                  Recover unpaid checkout
                </Link>
              ) : null}
              {id ? <OrderDelivery id={o.id} seller={seller} /> : null}
              {o.items.map((i) => (
                <View key={i.id}>
                  <Text style={styles.heading}>{i.title}</Text>
                  <Text>
                    {i.seller}; {i.format}; quantity {i.quantity};{" "}
                    {displayMoney(i.item_total, o.currency)}; refunded{" "}
                    {i.refunded_amount}; {i.status}
                  </Text>
                </View>
              ))}
              {o.privacy_notice ? <Text>{o.privacy_notice}</Text> : null}
              {o.refunds?.map((r) => (
                <Text key={r.id}>
                  Refund {r.id}: {r.status} / {r.amount} {r.currency}
                </Text>
              ))}
              {id &&
              !seller &&
              o.allowed_actions?.includes("refund_request") ? (
                <>
                  <Field
                    label="Refund request reason"
                    value={fields.reason ?? ""}
                    change={(v) => set("reason", v)}
                  />
                  <Field
                    label="Partial allocations (item ID:amount, comma-separated; blank for full remaining order)"
                    value={fields.items ?? ""}
                    change={(v) => set("items", v)}
                  />
                  <Button
                    title="Request refund review"
                    disabled={busy}
                    onPress={() =>
                      void run(() =>
                        commerce.refund(
                          o.id,
                          fields.reason ?? "",
                          fields.items
                            ? fields.items.split(",").map((v) => {
                                const [id, amount] = v.trim().split(":");
                                return { order_item_id: Number(id), amount };
                              })
                            : undefined,
                          key,
                        ),
                      )
                    }
                  />
                </>
              ) : null}
              {!seller ? (
                <Link href="/account/support">Contact support</Link>
              ) : null}
            </View>
          ))}
          {!id ? (
            <View style={styles.row}>
              <Button
                title="Previous page"
                disabled={page <= 1}
                onPress={() => setPage((p) => p - 1)}
              />
              <Text>
                Page {page} of {orders.data?.meta.last_page ?? 1}
              </Text>
              <Button
                title="Next page"
                disabled={page >= (orders.data?.meta.last_page ?? 1)}
                onPress={() => setPage((p) => p + 1)}
              />
            </View>
          ) : null}
        </>
      ) : null}
      <Button title="Refresh commerce" onPress={() => void refresh()} />
    </ScrollView>
  );
}
