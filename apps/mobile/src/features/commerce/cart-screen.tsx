import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Stack, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  commerceClient,
  displayMoney,
  type Book,
  type CommerceCart,
  type CommerceQuote,
} from "@books/api-client";
import { api, useAuth, usePreferences } from "@/services/api";
import { guestCartStorage } from "@/services/storage";
import { usePricingRefresh } from "@/features/seller-pricing/hooks";
import { BookCover } from "@/features/catalog/book-cover";
import { HomeIcon } from "@/features/home/icon";
import banner from "../../../assets/home/reading-header.png";
import logo from "../../../assets/images/pine-book-logo.webp";

const commerce = commerceClient(api);
const formatName: Record<string, string> = {
  pdf: "eBook (PDF)",
  epub: "eBook (EPUB)",
  paperback: "Paperback",
  hardcover: "Hardcover",
  audiobook: "Audiobook",
};

export function CartScreen() {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const currency = usePreferences((s) => s.currency);
  const market = usePreferences((s) => s.territory);
  const token = useAuth((s) => s.token);
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [coupon, setCoupon] = useState("");
  const [quote, setQuote] = useState<CommerceQuote | null>(null);
  const [estimateOpen, setEstimateOpen] = useState(false);
  const [guest, setGuest] = useState(false);
  const [address, setAddress] = useState({
    recipient: "",
    line1: "",
    city: "",
    region: "",
    postal_code: "",
  });
  const cart = useQuery({
    queryKey: ["commerce-cart", token, currency, market],
    queryFn: () => commerce.cart(currency, market),
    staleTime: 5000,
  });
  const data = cart.data?.data;
  const catalog = useQuery({
    queryKey: ["cart-book-art", currency, market],
    queryFn: () =>
      api<{ data: Book[] }>(
        `books?limit=48&currency=${currency}&territory=${market}`,
      ),
    enabled: !!data?.items.length,
  });
  useEffect(() => {
    void guestCartStorage
      .read()
      .then((value) => setGuest(!!value))
      .catch(() => undefined);
  }, [token]);
  useEffect(() => {
    setQuote(null);
  }, [data?.version, currency, market]);
  useEffect(() => {
    if (!quote) return;
    const remaining = new Date(quote.expires_at).getTime() - Date.now();
    if (!Number.isFinite(remaining) || remaining <= 0) {
      setQuote(null);
      return;
    }
    const timer = setTimeout(
      () => setQuote(null),
      Math.min(remaining, 2147483647),
    );
    return () => clearTimeout(timer);
  }, [quote]);
  const refresh = useCallback(async () => {
    setQuote(null);
    await cart.refetch();
  }, [cart.refetch]);
  usePricingRefresh(refresh);
  const count = data?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  const physical = !!data?.items.some(
    (item) => item.fulfillment_method === "pod",
  );
  const unavailable = !!data?.items.some((item) => !item.available);
  async function mutate(
    action: () => Promise<{ data: CommerceCart }>,
    message: string,
  ) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    setQuote(null);
    try {
      const result = await action();
      client.setQueryData(["commerce-cart", token, currency, market], result);
      setNotice(message);
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Your cart couldn’t be updated. Please retry.",
      );
      await cart.refetch();
    } finally {
      setBusy(false);
    }
  }
  async function estimate() {
    if (busy || !data) return;
    if (
      !address.region.trim() ||
      !address.postal_code.trim() ||
      (physical &&
        (!address.recipient.trim() ||
          !address.line1.trim() ||
          !address.city.trim()))
    ) {
      setNotice(
        "Enter the required location details to calculate your estimate.",
      );
      return;
    }
    setBusy(true);
    setNotice("");
    setQuote(null);
    try {
      const result = await commerce.quote({
        currency,
        market,
        channel: "native",
        coupon: coupon.trim() || undefined,
        billing_location: {
          country: market,
          region: address.region.trim(),
          postal_code: address.postal_code.trim(),
        },
        ...(physical ? { address: { ...address, country: market } } : {}),
      });
      if (result.data.cart_version !== data.version)
        throw new Error("Your cart changed. Refresh and try again.");
      setQuote(result.data);
      setEstimateOpen(false);
      setNotice(
        coupon.trim()
          ? "Coupon checked. Your estimate is updated."
          : "Your estimate is updated.",
      );
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Estimate unavailable. Please retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  const amount = (value: string | null | undefined) =>
    value == null ? "Unavailable" : displayMoney(value, currency);
  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false, title: "My Cart" }} />
      <StatusBar style="light" />
      <View style={s.frame}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 95 + insets.bottom }}
          refreshControl={
            <RefreshControl
              refreshing={cart.isRefetching}
              onRefresh={() => void refresh()}
              tintColor="#008777"
            />
          }
        >
          <View style={[s.hero, { paddingTop: Math.max(insets.top, 20) + 12 }]}>
            <Image
              source={banner}
              contentFit="cover"
              accessible={false}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={["#005c5060", "#003f3870"]}
              style={StyleSheet.absoluteFill}
            />
            <View style={s.brand}>
              <View style={s.logoClip}>
                <Image
                  source={logo}
                  contentFit="contain"
                  accessible={false}
                  style={{ width: 80, height: 36 }}
                />
              </View>
              <View>
                <Text style={s.brandName}>Pine Book Publishing</Text>
                <Text style={s.tagline}>GOOD BOOKS. BRIGHTER DAYS.</Text>
              </View>
            </View>
            <Text accessibilityRole="header" style={s.title}>
              My <Text style={{ color: "#f2dfaf" }}>Cart</Text>
            </Text>
            <Text style={s.subtitle}>Review your books before checkout.</Text>
          </View>
          <View style={s.body}>
            {cart.isPending ? (
              <ActivityIndicator
                color="#008777"
                accessibilityLabel="Loading cart"
                style={{ marginVertical: 30 }}
              />
            ) : cart.isError ? (
              <View style={s.empty}>
                <Text accessibilityRole="alert" style={s.heading}>
                  Your cart couldn’t be loaded.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void refresh()}
                  style={s.link}
                >
                  <Text style={s.linkText}>Try again</Text>
                </Pressable>
              </View>
            ) : !data?.items.length ? (
              <View style={s.empty}>
                <HomeIcon name="bag" size={50} />
                <Text style={s.heading}>Your next chapter awaits.</Text>
                <Text style={s.muted}>Add a book you love to your cart.</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push("/shop/search")}
                  style={s.checkout}
                >
                  <Text style={s.checkoutText}>Explore Books</Text>
                  <HomeIcon name="arrow" color="#fff" size={20} />
                </Pressable>
              </View>
            ) : (
              <>
                {data.items.map((item) => {
                  const book: Book = catalog.data?.data.find(
                    (book) => book.slug === item.slug,
                  ) ?? {
                    id: item.sku_id,
                    title: item.title,
                    slug: item.slug,
                    synopsis: "",
                    status: "published",
                    cover_url: item.cover_url,
                    authors: [],
                    editions: [],
                  };
                  const authors = book.authors
                    .map((author) => author.name)
                    .join(", ");
                  return (
                    <View key={item.id} style={s.item}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`View ${item.title}`}
                        onPress={() =>
                          router.push({
                            pathname: "/shop/[...path]",
                            params: { path: ["books", item.slug] },
                          })
                        }
                      >
                        <BookCover key={item.slug} book={book} width={76} />
                      </Pressable>
                      <View style={s.itemInfo}>
                        <Text style={s.bookTitle} numberOfLines={2}>
                          {item.title}
                        </Text>
                        <Text style={s.seller} numberOfLines={1}>
                          {authors || `Sold by ${item.seller}`}
                        </Text>
                        <View style={s.format}>
                          <HomeIcon
                            name={
                              item.edition_format === "audiobook"
                                ? "headphones"
                                : item.fulfillment_method === "digital"
                                  ? "file"
                                  : "book"
                            }
                            size={14}
                          />
                          <Text style={s.formatText}>
                            {formatName[item.edition_format] ??
                              item.edition_format}
                          </Text>
                        </View>
                        <View style={s.priceRow}>
                          <Text style={s.price}>{amount(item.unit_price)}</Text>
                          <View style={s.quantity}>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Decrease quantity for ${item.title}`}
                              disabled={
                                busy ||
                                item.quantity <= 1 ||
                                item.fulfillment_method === "digital"
                              }
                              onPress={() =>
                                void mutate(
                                  () =>
                                    commerce.item(item.id, {
                                      currency,
                                      market,
                                      quantity: item.quantity - 1,
                                      version: data.version,
                                    }),
                                  "Quantity updated.",
                                )
                              }
                              style={[
                                s.quantityButton,
                                (item.quantity <= 1 ||
                                  item.fulfillment_method === "digital") && {
                                  opacity: 0.35,
                                },
                              ]}
                            >
                              <HomeIcon
                                name="minus"
                                size={15}
                                color="#183b45"
                              />
                            </Pressable>
                            <Text
                              accessibilityLabel={`Quantity for ${item.title}: ${item.quantity}`}
                              style={s.quantityText}
                            >
                              {item.quantity}
                            </Text>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Increase quantity for ${item.title}`}
                              disabled={
                                busy ||
                                item.quantity >= 20 ||
                                item.fulfillment_method === "digital"
                              }
                              onPress={() =>
                                void mutate(
                                  () =>
                                    commerce.item(item.id, {
                                      currency,
                                      market,
                                      quantity: item.quantity + 1,
                                      version: data.version,
                                    }),
                                  "Quantity updated.",
                                )
                              }
                              style={[
                                s.quantityButton,
                                (item.quantity >= 20 ||
                                  item.fulfillment_method === "digital") && {
                                  opacity: 0.35,
                                },
                              ]}
                            >
                              <HomeIcon name="plus" size={15} color="#183b45" />
                            </Pressable>
                          </View>
                        </View>
                        {!item.available ? (
                          <Text style={s.error}>
                            Unavailable; remove before checkout.
                          </Text>
                        ) : item.fulfillment_method === "digital" ? (
                          <Text style={s.digitalNote}>
                            Digital edition · quantity 1
                          </Text>
                        ) : null}
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${item.title}`}
                        disabled={busy}
                        onPress={() =>
                          void mutate(
                            () =>
                              commerce.item(
                                item.id,
                                { currency, market, version: data.version },
                                true,
                              ),
                            "Book removed from your cart.",
                          )
                        }
                        style={s.remove}
                      >
                        <HomeIcon name="trash" size={17} color="#24404b" />
                      </Pressable>
                    </View>
                  );
                })}
                <View style={s.coupon}>
                  <View style={s.couponHeading}>
                    <HomeIcon name="tag" size={21} />
                    <Text style={s.couponLabel}>Apply Coupon Code</Text>
                  </View>
                  <View style={s.couponInputRow}>
                    <TextInput
                      accessibilityLabel="Coupon code"
                      placeholder="Enter code…"
                      placeholderTextColor="#7b9299"
                      autoCapitalize="characters"
                      value={coupon}
                      onChangeText={(value) => {
                        setCoupon(value);
                        setQuote(null);
                      }}
                      style={s.couponInput}
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Apply coupon"
                      disabled={busy || !coupon.trim() || unavailable}
                      onPress={() => {
                        setNotice("");
                        setEstimateOpen(true);
                      }}
                      style={s.apply}
                    >
                      <Text style={s.applyText}>Apply</Text>
                    </Pressable>
                  </View>
                </View>
                <View style={s.summary}>
                  <Text accessibilityRole="header" style={s.heading}>
                    Order Summary
                  </Text>
                  <View style={s.summaryRow}>
                    <Text style={s.summaryLabel}>
                      Subtotal ({count} {count === 1 ? "item" : "items"})
                    </Text>
                    <Text style={s.summaryValue}>
                      {amount(quote?.subtotal ?? data.subtotal)}
                    </Text>
                  </View>
                  {quote && Number(quote.discounts) > 0 ? (
                    <View style={s.summaryRow}>
                      <Text style={s.summaryLabel}>Discounts</Text>
                      <Text style={s.summaryValue}>
                        −{amount(quote.discounts)}
                      </Text>
                    </View>
                  ) : null}
                  <View style={s.summaryRow}>
                    <Text style={s.summaryLabel}>Shipping</Text>
                    <Text style={s.summaryValue}>
                      {quote ? amount(quote.shipping) : "At checkout"}
                    </Text>
                  </View>
                  <View style={s.summaryRow}>
                    <Text style={s.summaryLabel}>Estimated Tax</Text>
                    <Text style={s.summaryValue}>
                      {quote ? amount(quote.taxes) : "At checkout"}
                    </Text>
                  </View>
                  <View style={s.total}>
                    <Text style={s.heading}>
                      {quote ? "Estimated Total" : "Subtotal"}
                    </Text>
                    <Text style={s.totalPrice}>
                      {amount(quote?.total ?? data.subtotal)}
                    </Text>
                  </View>
                  {!quote ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Estimate shipping and tax"
                      onPress={() => {
                        setNotice("");
                        setEstimateOpen(true);
                      }}
                      style={s.link}
                    >
                      <Text style={s.linkText}>Estimate shipping & tax</Text>
                      <HomeIcon name="chevron" size={14} />
                    </Pressable>
                  ) : (
                    <Text style={s.digitalNote}>
                      Estimate only. Final totals are confirmed at checkout.
                    </Text>
                  )}
                </View>
                <View style={s.benefits}>
                  {(
                    [
                      ["shield", "Secure Payment", "Protected checkout"],
                      ["box", "Order Support", "Here to help"],
                      ["truck", "Delivery", "Options at checkout"],
                    ] as const
                  ).map(([icon, title, body]) => (
                    <View key={title} style={s.benefit}>
                      <HomeIcon name={icon} size={23} />
                      <View style={{ flexShrink: 1 }}>
                        <Text style={s.benefitTitle}>{title}</Text>
                        <Text style={s.benefitText}>{body}</Text>
                      </View>
                    </View>
                  ))}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Secure Checkout"
                  disabled={busy || unavailable}
                  onPress={() =>
                    router.push({
                      pathname: "/shop/[...path]",
                      params: {
                        path: ["checkout"],
                        ...(quote?.coupon ? { coupon: quote.coupon } : {}),
                      },
                    })
                  }
                  style={[s.checkout, unavailable && { opacity: 0.5 }]}
                >
                  <LinearGradient
                    colors={["#006a60", "#119d8c"]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <HomeIcon name="lock" size={20} color="#fff" />
                  <Text style={s.checkoutText}>Secure Checkout</Text>
                  <HomeIcon name="arrow" size={20} color="#fff" />
                </Pressable>
                {data.items.some(
                  (item) => item.fulfillment_method === "digital",
                ) ? (
                  <Text style={s.policy}>
                    Digital checkout is currently unavailable in the app. You
                    can keep these books in your cart.
                  </Text>
                ) : null}
              </>
            )}
            {notice && !estimateOpen ? (
              <Text accessibilityRole="alert" style={s.notice}>
                {notice}
              </Text>
            ) : null}
            {token && guest ? (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() =>
                  void mutate(
                    () => commerce.merge(currency, market),
                    "Saved guest bag merged.",
                  )
                }
                style={s.link}
              >
                <Text style={s.linkText}>Merge your saved guest bag</Text>
              </Pressable>
            ) : null}
          </View>
        </ScrollView>
        <View
          accessibilityRole="tablist"
          accessibilityLabel="Main navigation"
          style={[s.nav, { paddingBottom: Math.max(insets.bottom, 10) }]}
        >
          {(
            [
              ["Home", "home", "/shop"],
              ["Explore", "search", "/shop/search"],
              ["Bag", "bag", "/shop/cart"],
              ["Library", "book", "/shop/library"],
              ["Profile", "user", token ? "/account" : "/login"],
            ] as const
          ).map(([label, icon, href]) => (
            <Pressable
              key={label}
              accessibilityRole="tab"
              accessibilityLabel={label}
              aria-selected={label === "Bag"}
              accessibilityState={{ selected: label === "Bag" }}
              onPress={() => {
                if (label !== "Bag") router.push(href);
              }}
              style={s.navItem}
            >
              <View>
                <HomeIcon
                  name={icon}
                  size={25}
                  color={label === "Bag" ? "#008377" : "#6b858e"}
                  filled={label === "Bag"}
                />
                {label === "Bag" && count > 0 ? (
                  <View style={s.badge}>
                    <Text style={s.badgeText}>
                      {count > 99 ? "99+" : count}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text
                style={[
                  s.navLabel,
                  label === "Bag" && { color: "#008377", fontWeight: "700" },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      <Modal
        visible={estimateOpen}
        transparent
        animationType={reduced ? "none" : "fade"}
        onRequestClose={() => {
          if (!busy) setEstimateOpen(false);
        }}
      >
        <View style={s.backdrop}>
          <View accessibilityViewIsModal style={s.modal}>
            <View style={s.modalHeader}>
              <Text accessibilityRole="header" style={s.heading}>
                Delivery & Tax Estimate
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close estimate"
                disabled={busy}
                onPress={() => setEstimateOpen(false)}
                style={s.quantityButton}
              >
                <HomeIcon name="close" size={22} />
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={s.muted}>
                Enter your {physical ? "delivery address" : "billing location"}{" "}
                for {market === "CA" ? "Canada" : "United States"} ({currency}).
              </Text>
              {(physical
                ? ["recipient", "line1", "city", "region", "postal_code"]
                : ["region", "postal_code"]
              ).map((field) => (
                <View key={field} style={{ marginTop: 12 }}>
                  <Text style={s.fieldLabel}>
                    {
                      (
                        {
                          recipient: "Recipient",
                          line1: "Street address",
                          city: "City",
                          region: "State / Province",
                          postal_code: "Postal code",
                        } as Record<string, string>
                      )[field]
                    }
                  </Text>
                  <TextInput
                    accessibilityLabel={field}
                    value={address[field as keyof typeof address]}
                    onChangeText={(value) =>
                      setAddress((old) => ({ ...old, [field]: value }))
                    }
                    style={s.field}
                  />
                </View>
              ))}
              {notice && estimateOpen ? (
                <Text accessibilityRole="alert" style={s.error}>
                  {notice}
                </Text>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Calculate estimate"
                disabled={busy}
                onPress={() => void estimate()}
                style={s.checkout}
              >
                {busy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={s.checkoutText}>Calculate Estimate</Text>
                )}
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#f3f8f5" },
  frame: { flex: 1, width: "100%", maxWidth: 600, alignSelf: "center" },
  hero: {
    paddingHorizontal: 22,
    paddingBottom: 22,
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
    overflow: "hidden",
    backgroundColor: "#00665b",
  },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 21,
  },
  logoClip: { width: 28, height: 36, overflow: "hidden" },
  brandName: { fontFamily: "PineDisplay", fontSize: 18, color: "#fff9ee" },
  tagline: {
    fontFamily: "PineSans",
    fontSize: 6.5,
    color: "#fff4dd",
    letterSpacing: 1.5,
    marginTop: 3,
  },
  title: {
    fontFamily: "PineDisplay",
    fontSize: 43,
    lineHeight: 53,
    color: "#fffbed",
  },
  subtitle: {
    fontFamily: "PineSans",
    fontSize: 13,
    color: "#e9f5ed",
    marginTop: 3,
  },
  body: { padding: 15, gap: 11 },
  item: {
    flexDirection: "row",
    gap: 12,
    padding: 10,
    paddingRight: 12,
    borderRadius: 15,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#edf2ef",
    boxShadow: "0px 3px 12px #183b4210",
  },
  itemInfo: { flex: 1, paddingTop: 2, gap: 5 },
  bookTitle: {
    fontFamily: "PineDisplay",
    fontSize: 19,
    color: "#14313e",
    paddingRight: 25,
    lineHeight: 23,
  },
  seller: {
    fontFamily: "PineSans",
    fontSize: 11,
    color: "#617b85",
    paddingRight: 18,
  },
  format: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 9,
    backgroundColor: "#e0f1eb",
  },
  formatText: { fontFamily: "PineSans", fontSize: 10, color: "#006e64" },
  priceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
    flexWrap: "wrap",
    marginTop: 1,
  },
  price: {
    fontFamily: "PineSans",
    fontWeight: "700",
    fontSize: 15,
    color: "#153944",
  },
  quantity: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#dbe7e5",
    borderRadius: 14,
  },
  quantityButton: {
    width: 29,
    minHeight: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  quantityText: {
    fontFamily: "PineSans",
    fontSize: 13,
    fontWeight: "600",
    color: "#173c45",
    minWidth: 22,
    textAlign: "center",
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: "#e3ece8",
  },
  remove: {
    position: "absolute",
    right: 8,
    top: 6,
    width: 30,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 17,
    backgroundColor: "#edf4f1",
  },
  digitalNote: {
    fontFamily: "PineSans",
    fontSize: 9,
    lineHeight: 14,
    color: "#73878a",
  },
  coupon: {
    backgroundColor: "#fff",
    borderRadius: 14,
    padding: 12,
    gap: 8,
    flexDirection: "row",
    alignItems: "center",
  },
  couponHeading: { flexDirection: "row", gap: 9, alignItems: "center" },
  couponLabel: {
    fontFamily: "PineSans",
    fontSize: 13,
    fontWeight: "600",
    color: "#193945",
  },
  couponInputRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    borderWidth: 1,
    borderColor: "#dce7e2",
    borderRadius: 23,
    overflow: "hidden",
  },
  couponInput: {
    minWidth: 0,
    flex: 1,
    fontFamily: "PineSans",
    fontSize: 12,
    paddingHorizontal: 13,
    minHeight: 42,
    color: "#173e43",
  },
  apply: {
    paddingHorizontal: 12,
    minHeight: 42,
    justifyContent: "center",
    borderRadius: 23,
    backgroundColor: "#008c7c",
  },
  applyText: {
    fontFamily: "PineSans",
    fontSize: 13,
    color: "#fff",
    fontWeight: "600",
  },
  summary: { backgroundColor: "#fff", borderRadius: 16, padding: 14, gap: 8 },
  heading: { fontFamily: "PineDisplay", fontSize: 23, color: "#123945" },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  summaryLabel: { fontFamily: "PineSans", fontSize: 12, color: "#627d85" },
  summaryValue: { fontFamily: "PineSans", fontSize: 12, color: "#3a626c" },
  total: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: "#e0e9e4",
    paddingTop: 9,
    marginTop: 2,
    gap: 5,
  },
  totalPrice: {
    fontFamily: "PineSans",
    fontSize: 24,
    fontWeight: "700",
    color: "#00685d",
  },
  link: { minHeight: 33, flexDirection: "row", alignItems: "center", gap: 5 },
  linkText: { fontFamily: "PineSans", fontSize: 11, color: "#007b6e" },
  benefits: { flexDirection: "row", gap: 6 },
  benefit: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 7,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: "#e4f1eb",
  },
  benefitTitle: {
    fontFamily: "PineSans",
    fontSize: 8,
    fontWeight: "600",
    color: "#244751",
  },
  benefitText: {
    fontFamily: "PineSans",
    fontSize: 7,
    color: "#65808a",
    marginTop: 3,
  },
  checkout: {
    minHeight: 51,
    borderRadius: 28,
    backgroundColor: "#008b7b",
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
    marginTop: 2,
  },
  checkoutText: {
    fontFamily: "PineSans",
    fontSize: 17,
    fontWeight: "600",
    color: "#fff",
  },
  policy: {
    fontFamily: "PineSans",
    fontSize: 10,
    lineHeight: 16,
    color: "#73898c",
  },
  notice: {
    fontFamily: "PineSans",
    fontSize: 12,
    lineHeight: 18,
    color: "#006859",
    padding: 12,
    borderRadius: 11,
    backgroundColor: "#e1f1e8",
  },
  error: {
    fontFamily: "PineSans",
    fontSize: 11,
    lineHeight: 17,
    color: "#ad473b",
  },
  empty: { padding: 25, alignItems: "center", gap: 15 },
  muted: {
    fontFamily: "PineSans",
    fontSize: 12,
    lineHeight: 18,
    color: "#68818a",
  },
  nav: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    paddingTop: 9,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: "#fcfefc",
    borderTopWidth: 1,
    borderTopColor: "#e2ebe5",
  },
  navItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    minHeight: 44,
  },
  navLabel: { fontFamily: "PineSans", fontSize: 11, color: "#627d85" },
  badge: {
    position: "absolute",
    top: -5,
    right: -8,
    minWidth: 14,
    height: 14,
    borderRadius: 8,
    backgroundColor: "#ef6052",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 2,
  },
  badgeText: {
    fontFamily: "PineSans",
    fontSize: 8,
    color: "#fff",
    fontWeight: "700",
  },
  backdrop: {
    flex: 1,
    justifyContent: "center",
    backgroundColor: "#003b34aa",
    padding: 22,
  },
  modal: {
    width: "100%",
    maxWidth: 460,
    maxHeight: "85%",
    alignSelf: "center",
    padding: 20,
    borderRadius: 22,
    backgroundColor: "#f7fcf8",
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 10,
  },
  fieldLabel: {
    fontFamily: "PineSans",
    fontSize: 12,
    color: "#345e65",
    marginBottom: 5,
  },
  field: {
    borderWidth: 1,
    borderColor: "#cfe0d6",
    borderRadius: 10,
    padding: 11,
    minHeight: 43,
    fontFamily: "PineSans",
    fontSize: 14,
    backgroundColor: "#fff",
    color: "#1a4b4c",
  },
});
