import { useCallback, useState } from "react";
import { ActivityIndicator, Text, TextInput, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { displayMoney, type DisplayPrice } from "@books/api-client";
import { Button, styles } from "@/components/ui";
import { usePreferences } from "@/services/api";
import { pricing } from "@/features/seller-pricing/api";
import { usePricingRefresh } from "@/features/seller-pricing/hooks";
export function PublicPricing({ sku }: { sku: number }) {
  const currency = usePreferences((s) => s.currency),
    market = usePreferences((s) => s.territory);
  const [coupon, setCoupon] = useState(""),
    [preview, setPreview] = useState<DisplayPrice | null>(null),
    [error, setError] = useState("");
  const price = useQuery({
    queryKey: ["public-price", sku, currency, market],
    queryFn: () => pricing.display(sku, currency, market),
    staleTime: 15000,
    refetchInterval: 30000,
  });
  const refresh = useCallback(async () => {
    setPreview(null);
    await price.refetch();
  }, [price.refetch]);
  usePricingRefresh(refresh);
  const value = preview ?? price.data?.data;
  return (
    <View style={{ gap: 8 }}>
      {price.isFetching ? (
        <ActivityIndicator accessibilityLabel="Refreshing price" />
      ) : null}
      {price.error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          Price could not be refreshed. Any previous price may be stale.
        </Text>
      ) : null}
      {value ? (
        <>
          <Text style={styles.heading}>
            {displayMoney(value.effective_price, value.currency)}
          </Text>
          {value.applicable_promotion_ids.length ? (
            <Text style={styles.badge}>
              Promotional price / save{" "}
              {displayMoney(value.discount_amount, value.currency)}
            </Text>
          ) : null}
          <Text style={styles.muted}>
            Display estimate; version {value.price_version}. Updated{" "}
            {new Date(value.priced_at).toISOString()}
          </Text>
        </>
      ) : null}
      <Text style={styles.muted}>
        No purchases are enabled by this pricing preview.
      </Text>
      <TextInput
        accessibilityLabel="Coupon preview code"
        placeholder="Coupon preview code"
        style={styles.input}
        value={coupon}
        onChangeText={setCoupon}
        autoCapitalize="characters"
      />
      <Button
        title="Preview coupon"
        onPress={() => {
          setError("");
          void pricing
            .preview(sku, currency, market, coupon)
            .then((r) => {
              setPreview(r.data);
              if (!r.data.coupon_eligible)
                setError("Coupon is not eligible for this display preview.");
            })
            .catch(() => setError("Preview unavailable. Please retry."));
        }}
      />
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Button title="Refresh price" onPress={() => void refresh()} />
    </View>
  );
}
