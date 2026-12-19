import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReducedMotion } from "react-native-reanimated";
import { useQuery } from "@tanstack/react-query";
import { commerceClient, displayMoney } from "@books/api-client";
import { api, useAuth, usePreferences } from "@/services/api";
import { HomeIcon } from "@/features/home/icon";
import { Image } from "expo-image";
const commerce = commerceClient(api);

export function CartDrawer({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const currency = usePreferences((s) => s.currency);
  const market = usePreferences((s) => s.territory);
  const token = useAuth((s) => s.token);
  const cart = useQuery({
    queryKey: ["commerce-cart", token, currency, market],
    queryFn: () => commerce.cart(currency, market),
    enabled: visible,
  });
  const data = cart.data?.data;
  function go(href: "/shop/cart" | "/shop/checkout") {
    onClose();
    router.push(href);
  }
  return (
    <Modal
      visible={visible}
      transparent
      animationType={reduced ? "none" : "slide"}
      onRequestClose={onClose}
    >
      <View style={s.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel="Close cart drawer"
          onPress={onClose}
        />
        <View
          accessibilityViewIsModal
          style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 18) }]}
        >
          <View style={s.handle} />
          <View style={s.row}>
            <View style={s.success}>
              <HomeIcon name="check" size={22} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>Added to your bag</Text>
              <Text style={s.muted}>Your next chapter is waiting.</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close cart"
              onPress={onClose}
              style={s.close}
            >
              <HomeIcon name="close" />
            </Pressable>
          </View>
          {cart.isPending ? (
            <ActivityIndicator color="#008377" />
          ) : cart.isError ? (
            <View style={{ gap: 8 }}>
              <Text accessibilityRole="alert" style={s.muted}>
                Your item was added. The bag preview could not be loaded.
              </Text>
              <Pressable onPress={() => void cart.refetch()}>
                <Text style={s.link}>Try again</Text>
              </Pressable>
            </View>
          ) : (
            <ScrollView
              style={{ maxHeight: 290 }}
              contentContainerStyle={{ gap: 14 }}
            >
              {data?.items.map((item) => (
                <View key={item.id} style={s.row}>
                  <View
                    style={{
                      width: 48,
                      height: 70,
                      borderRadius: 4,
                      backgroundColor: "#deebe3",
                      justifyContent: "center",
                      alignItems: "center",
                      overflow: "hidden",
                    }}
                  >
                    {item.cover_url ? (
                      <Image
                        source={{ uri: item.cover_url }}
                        style={{ width: 48, height: 70 }}
                        contentFit="cover"
                      />
                    ) : (
                      <HomeIcon name="book" />
                    )}
                  </View>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={s.itemTitle}>{item.title}</Text>
                    <Text style={s.muted}>
                      {item.edition_format.toUpperCase()} · Qty {item.quantity}
                    </Text>
                    <Text style={s.link}>
                      {item.line_total == null
                        ? "Price unavailable"
                        : displayMoney(item.line_total, data.currency)}
                    </Text>
                  </View>
                </View>
              ))}
            </ScrollView>
          )}
          {data ? (
            <View style={[s.row, s.total]}>
              <Text style={s.itemTitle}>Subtotal</Text>
              <Text style={s.itemTitle}>
                {displayMoney(data.subtotal, data.currency)}
              </Text>
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={() => go("/shop/cart")}
            style={s.outline}
          >
            <Text style={s.link}>View Cart</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => go("/shop/checkout")}
            style={s.primary}
          >
            <Text style={s.white}>Checkout</Text>
            <HomeIcon name="arrow" color="#fff" size={18} />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "#002d2b88",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#f5faf7",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    gap: 16,
    maxHeight: "85%",
    width: "100%",
    maxWidth: 600,
    alignSelf: "center",
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 4,
    backgroundColor: "#b8cdc5",
    alignSelf: "center",
  },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  success: { backgroundColor: "#dcefe4", padding: 10, borderRadius: 25 },
  close: { padding: 10 },
  title: { fontFamily: "PineDisplay", fontSize: 25, color: "#103e3b" },
  muted: {
    fontFamily: "PineSans",
    fontSize: 12,
    lineHeight: 18,
    color: "#6d8382",
  },
  itemTitle: {
    fontFamily: "PineSans",
    fontSize: 15,
    fontWeight: "700",
    color: "#153e3a",
  },
  link: {
    fontFamily: "PineSans",
    fontSize: 14,
    color: "#007b6e",
    fontWeight: "600",
  },
  total: {
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: "#dbe8e0",
    paddingTop: 14,
  },
  outline: {
    borderWidth: 1,
    borderColor: "#008377",
    borderRadius: 24,
    minHeight: 46,
    justifyContent: "center",
    alignItems: "center",
  },
  primary: {
    backgroundColor: "#008377",
    borderRadius: 24,
    minHeight: 48,
    justifyContent: "center",
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
  },
  white: {
    fontFamily: "PineSans",
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
  },
});
