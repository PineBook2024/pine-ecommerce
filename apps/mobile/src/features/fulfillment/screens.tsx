import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  Text,
  View,
} from "react-native";
import { Link } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { fulfillmentClient } from "@books/api-client";
import { api, useAuth } from "@/services/api";
import { Button, styles } from "@/components/ui";
import { usePricingRefresh } from "@/features/seller-pricing/hooks";
const client = fulfillmentClient(api);
export { LibraryScreen } from "./library-screen";
export function OrderDelivery({
  id,
  seller = false,
}: {
  id: number;
  seller?: boolean;
}) {
  const { token, sellerId } = useAuth();
  const query = useQuery({
    queryKey: ["fulfillment-order", token, sellerId, seller, id],
    queryFn: () => client.order(id, seller),
    enabled: !!token,
  });
  const refresh = useCallback(
    () => (token ? query.refetch() : Promise.resolve()),
    [token, query.refetch],
  );
  usePricingRefresh(refresh);
  return (
    <View style={styles.card}>
      <Text style={styles.heading}>Delivery and tracking</Text>
      <Button title="Refresh delivery" onPress={refresh} />
      {query.error ? (
        <Text accessibilityRole="alert">{query.error.message}</Text>
      ) : null}
      {query.isLoading ? <ActivityIndicator /> : null}
      {query.data?.data.items.map((i) => (
        <View key={i.order_item_id}>
          <Text>
            {i.title} {i.format}
          </Text>
          <Text>{i.status.replaceAll("_", " ")}</Text>
          {i.entitlement_id ? (
            <Link
              href={{
                pathname: "/(account)/account/[...path]",
                params: { path: ["library", String(i.entitlement_id)] },
              }}
            >
              Open purchased edition
            </Link>
          ) : null}
          {i.events.map((e, n) => (
            <Text key={n}>
              {e.status} {new Date(e.received_at).toLocaleString()}
            </Text>
          ))}
          {i.exceptions.map((e, n) => (
            <Text key={n}>
              Delivery needs attention: {e.category.replaceAll("_", " ")}.
              Contact support.
            </Text>
          ))}
        </View>
      ))}
      {query.data?.data.shipments.map((s) => (
        <View key={s.id}>
          <Text>
            {s.carrier}: {s.status}
          </Text>
          <Text>{s.tracking_number}</Text>
          {s.tracking_url ? (
            <Button
              title="Track shipment"
              onPress={() => void Linking.openURL(s.tracking_url!)}
            />
          ) : (
            <Text>
              {query.data.data.mode === "mock"
                ? "Test tracking only; no physical shipment."
                : "Tracking link is not available yet."}
            </Text>
          )}
          {s.events.map((e, n) => (
            <Text key={n}>
              {e.status} {new Date(e.occurred_at).toLocaleString()}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}
export function PodReadinessScreen() {
  const { token, sellerId } = useAuth();
  const [page, setPage] = useState(1),
    [notice, setNotice] = useState("");
  const query = useQuery({
    queryKey: ["pod-products", token, sellerId, page],
    queryFn: () => client.products(page),
    enabled: !!token,
  });
  const refresh = useCallback(
    () => (token ? query.refetch() : Promise.resolve()),
    [token, query.refetch],
  );
  usePricingRefresh(refresh);
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.title}>Print readiness</Text>
      <Text>
        Production POD is blocked until a contracted provider is approved.
      </Text>
      <Button title="Refresh readiness" onPress={() => void query.refetch()} />
      {notice ? <Text accessibilityLiveRegion="polite">{notice}</Text> : null}
      {query.error ? (
        <Text accessibilityRole="alert">{query.error.message}</Text>
      ) : null}
      {query.data?.data.data.map((p) => (
        <View key={p.id} style={styles.card}>
          <Text>
            {p.title} {p.edition_format}
          </Text>
          <Text>{p.readiness_status}</Text>
          {p.errors.map((e) => (
            <Text key={e}>{e.replaceAll("_", " ")}</Text>
          ))}
          <Button
            title="Validate print assets"
            onPress={() => {
              void client
                .validate(p.edition_id)
                .then(() =>
                  setNotice(
                    "Validation queued. Refresh readiness after processing.",
                  ),
                )
                .catch((e) => setNotice(e.message));
            }}
          />
        </View>
      ))}
      <Button
        title="Previous"
        disabled={page <= 1}
        onPress={() => setPage((p) => p - 1)}
      />
      <Button
        title="Next"
        disabled={!query.data || page >= query.data.data.last_page}
        onPress={() => setPage((p) => p + 1)}
      />
    </ScrollView>
  );
}
