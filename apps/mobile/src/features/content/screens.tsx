import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Link } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  operationsClient,
  displayMoney,
  minorDecimal,
} from "@books/api-client";
import { api, useAuth, usePreferences } from "@/services/api";
import { Button, styles } from "@/components/ui";
import { usePricingRefresh } from "@/features/seller-pricing/hooks";
const client = operationsClient(api);
export function MarketingHighlights() {
  const market = usePreferences((s) => s.territory),
    currency = usePreferences((s) => s.currency);
  const query = useQuery({
    queryKey: ["public-home", market, currency],
    queryFn: () =>
      client.home(
        new URLSearchParams({ market, currency, channel: "mobile" }).toString(),
      ),
  });
  return (
    <View style={styles.card}>
      <Text style={styles.heading}>Featured at the bookstore</Text>
      {query.data?.data.campaigns.map((c) => (
        <View key={c.id}>
          <Text style={styles.heading}>{c.headline}</Text>
          <Text>{c.body}</Text>
          <Link
            href={
              c.href.startsWith("/policies/")
                ? (("/shop/pages/" + c.href.slice(10)) as "/shop/pages/page")
                : c.href.startsWith("/pages/")
                  ? (("/shop" + c.href) as "/shop/pages/page")
                  : "/shop/search"
            }
          >
            Explore offer
          </Link>
        </View>
      ))}
      <Link href="/shop/pages/privacy">Privacy and marketplace policies</Link>
      <Link href="/account/marketing-preferences">Marketing preferences</Link>
    </View>
  );
}
export function ContentPageScreen({ slug }: { slug: string }) {
  const query = useQuery({
    queryKey: ["public-content", slug],
    queryFn: () => client.publicPage(slug),
  });
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.title}>
        {query.data?.data.title ?? "Marketplace information"}
      </Text>
      {query.isPending ? <ActivityIndicator /> : null}
      {query.error ? (
        <Text accessibilityRole="alert">
          Content unavailable. Retry after publication.
        </Text>
      ) : null}
      <Text style={styles.text}>{query.data?.data.content}</Text>
      <Button title="Refresh content" onPress={() => void query.refetch()} />
    </ScrollView>
  );
}
export function MarketingPreferences() {
  const { token } = useAuth(),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: ["marketing-preferences", token],
    queryFn: () => client.preferences(),
    enabled: !!token,
  });
  async function change() {
    setBusy(true);
    try {
      await client.preference(!query.data?.data.opted_in);
      await query.refetch();
      setMessage(
        "Preference recorded. External marketing delivery remains disabled.",
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Preference unavailable.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={styles.page}>
      <Text style={styles.title}>Marketing preferences</Text>
      <Text>
        Optional offers are off by default. Order, security and service notices
        are unaffected.
      </Text>
      {!token ? (
        <Link href="/login">Sign in to manage preferences</Link>
      ) : (
        <>
          <Text>{query.data?.data.opted_in ? "Opted in" : "Opted out"}</Text>
          <Button
            title={
              query.data?.data.opted_in
                ? "Withdraw marketing consent"
                : "Opt in to optional offers"
            }
            disabled={busy || query.isPending || query.isError}
            onPress={() => void change()}
          />
        </>
      )}
      {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
    </View>
  );
}
export function SellerReportScreen() {
  const { token, sellerId } = useAuth(),
    [currency, setCurrency] = useState<"USD" | "CAD">("USD"),
    [from, setFrom] = useState(
      () => new Date().toISOString().slice(0, 7) + "-01",
    ),
    [to, setTo] = useState(() => new Date().toISOString().slice(0, 10)),
    [page, setPage] = useState(1);
  const q = new URLSearchParams({
    currency,
    from,
    to,
    page: String(page),
  }).toString();
  const query = useQuery({
    queryKey: ["seller-report", token, sellerId, q],
    queryFn: () => client.report("seller", q),
    enabled: !!token,
  });
  const refresh = useCallback(
    () => (token ? query.refetch() : Promise.resolve()),
    [token, query.refetch],
  );
  usePricingRefresh(refresh);
  const r = query.data?.data;
  return (
    <ScrollView
      contentContainerStyle={styles.page}
      refreshControl={
        <RefreshControl refreshing={query.isRefetching} onRefresh={refresh} />
      }
    >
      <Text style={styles.title}>Seller sales reports</Text>
      <Text>Verified captured sales. Currency totals are independent.</Text>
      {!token ? <Link href="/login">Sign in to view reports</Link> : null}
      <View style={styles.row}>
        {(["USD", "CAD"] as const).map((c) => (
          <Button
            key={c}
            title={(currency === c ? "Selected " : "") + c}
            onPress={() => {
              setCurrency(c);
              setPage(1);
            }}
          />
        ))}
      </View>
      <TextInput
        accessibilityLabel="Report period from YYYY-MM-DD"
        value={from}
        onChangeText={setFrom}
        style={styles.input}
      />
      <TextInput
        accessibilityLabel="Report period to YYYY-MM-DD"
        value={to}
        onChangeText={setTo}
        style={styles.input}
      />
      {query.isPending && token ? <ActivityIndicator /> : null}
      {query.error ? (
        <Text accessibilityRole="alert">{query.error.message}</Text>
      ) : null}
      {r ? (
        <>
          <Text>
            {r.orders} paid orders / {r.units} units
          </Text>
          {Object.entries(r.totals).map(([k, v]) => (
            <View key={k} style={styles.card}>
              <Text style={styles.heading}>{k.replaceAll("_", " ")}</Text>
              <Text>{displayMoney(v, r.currency)}</Text>
            </View>
          ))}
          <Text>{r.notice}</Text>
          {(["daily", "books", "formats"] as const).map((group) => (
            <View key={group} style={styles.card}>
              <Text style={styles.heading}>Sales by {group}</Text>
              {r[group].length ? (
                r[group].map((row) => (
                  <Text key={row.key}>
                    {row.label}: {row.units} units /{" "}
                    {displayMoney(minorDecimal(row.gross_minor), r.currency)}
                  </Text>
                ))
              ) : (
                <Text>No captured sales in this period.</Text>
              )}
            </View>
          ))}
          {r.items.data.map((item) => (
            <View style={styles.card} key={item.order_item_id}>
              <Text>
                {item.title} / {item.format} / {item.order_number}
              </Text>
              <Text>
                Gross {item.gross}; refunded {item.refunds}; commission{" "}
                {item.commission}; seller costs {item.seller_costs} {r.currency}
              </Text>
            </View>
          ))}
          <Button
            title="Previous page"
            disabled={page <= 1}
            onPress={() => setPage((p) => p - 1)}
          />
          <Text>
            Page {page} of {r.items.last_page}
          </Text>
          <Button
            title="Next page"
            disabled={page >= r.items.last_page}
            onPress={() => setPage((p) => p + 1)}
          />
        </>
      ) : null}
    </ScrollView>
  );
}
