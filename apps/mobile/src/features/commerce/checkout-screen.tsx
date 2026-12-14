import { useCallback, useEffect, useRef, useState } from "react";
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
import { Stack, router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as WebBrowser from "expo-web-browser";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReducedMotion } from "react-native-reanimated";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  commerceClient,
  displayMoney,
  type Book,
  type CommerceAddress,
  type CommerceQuote,
  type CommerceSession,
} from "@books/api-client";
import { api, useAuth, usePreferences } from "@/services/api";
import { usePricingRefresh } from "@/features/seller-pricing/hooks";
import { HomeIcon, type HomeIconName } from "@/features/home/icon";
import { BookCover } from "@/features/catalog/book-cover";
import banner from "../../../assets/home/reading-header.png";
import logo from "../../../assets/images/pine-book-logo.webp";

const commerce = commerceClient(api);
function key() {
  return (
    "mobile-checkout-" + Date.now() + "-" + Math.random().toString(36).slice(2)
  );
}
function addressFields(
  value: CommerceAddress,
  country: string,
): CommerceAddress {
  return {
    recipient: value.recipient,
    line1: value.line1,
    line2: value.line2 ?? "",
    city: value.city,
    region: value.region,
    postal_code: value.postal_code,
    country,
  };
}
const labels: Record<string, string> = {
  recipient: "Full name",
  line1: "Street address",
  line2: "Apartment / Suite (optional)",
  city: "City",
  region: "State / Province",
  postal_code: "Postal code",
};
const formatLabel: Record<string, string> = {
  paperback: "Paperback",
  hardcover: "Hardcover",
  pdf: "eBook (PDF)",
  epub: "eBook (EPUB)",
  audiobook: "Audiobook",
};
function SectionTitle({
  icon,
  title,
  action,
  actionLabel,
}: {
  icon: HomeIconName;
  title: string;
  action?: () => void;
  actionLabel?: string;
}) {
  return (
    <View style={s.sectionTitle}>
      <View style={s.sectionIcon}>
        <HomeIcon name={icon} size={23} />
      </View>
      <Text accessibilityRole="header" style={s.heading}>
        {title}
      </Text>
      {action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel ?? "Edit " + title}
          onPress={action}
          style={s.edit}
        >
          <HomeIcon name="edit" size={15} />
          <Text style={s.editText}>Edit</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
export function CheckoutScreen() {
  const params = useLocalSearchParams<{
    session_id?: string;
    coupon?: string;
  }>();
  const token = useAuth((state) => state.token);
  const currency = usePreferences((state) => state.currency);
  const market = usePreferences((state) => state.territory);
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const client = useQueryClient();
  const [address, setAddress] = useState<CommerceAddress>({
    recipient: "",
    line1: "",
    line2: "",
    city: "",
    region: "",
    postal_code: "",
    country: market,
  });
  const [editAddress, setEditAddress] = useState(false);
  const [addressChosen, setAddressChosen] = useState(false);
  const [coupon, setCoupon] = useState(params.coupon ?? "");
  const [quote, setQuote] = useState<CommerceQuote | null>(null);
  const [session, setSession] = useState<CommerceSession | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const requestKey = useRef(key());
  const sessionId = params.session_id ?? session?.id;
  const cart = useQuery({
    queryKey: ["commerce-cart", token, currency, market],
    queryFn: () => commerce.cart(currency, market),
    enabled: !sessionId,
  });
  const profile = useQuery({
    queryKey: ["mobile-checkout-profile", token],
    queryFn: () =>
      api<{
        data: { name: string; email: string; email_verified_at: string | null };
      }>("account/profile"),
    enabled: !!token,
  });
  const savedAddresses = useQuery({
    queryKey: ["mobile-checkout-addresses", token],
    queryFn: () =>
      api<{ data: (CommerceAddress & { id: number })[] }>("account/addresses"),
    enabled: !!token && !sessionId,
  });
  const catalog = useQuery({
    queryKey: ["cart-book-art", currency, market],
    queryFn: () =>
      api<{ data: Book[] }>(
        `books?limit=48&currency=${currency}&territory=${market}`,
      ),
    enabled: !!cart.data?.data.items.length && !sessionId,
  });
  const status = useQuery({
    queryKey: ["commerce-session", token, sessionId],
    queryFn: () => commerce.status(sessionId!),
    enabled: !!token && !!sessionId,
    refetchInterval: (query) =>
      query.state.data &&
      ["completed", "cancelled", "expired", "failed"].includes(
        query.state.data.data.status,
      )
        ? false
        : 5000,
  });
  const current = status.data?.data ?? session;
  const physical = !!cart.data?.data.items.some(
    (item) => item.fulfillment_method === "pod",
  );
  const count =
    cart.data?.data.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  const paid =
    !!current &&
    ["succeeded", "partially_refunded", "refunded"].includes(
      current.payment_status ?? "",
    );
  useEffect(() => {
    if (addressChosen) return;
    const first = savedAddresses.data?.data.find(
      (item) => item.country === market,
    );
    if (first) {
      setAddress(addressFields(first, market));
      setAddressChosen(true);
    }
  }, [savedAddresses.data, market, addressChosen]);
  useEffect(() => {
    setQuote(null);
    setAddress((old) => ({ ...old, country: market }));
  }, [currency, market, cart.data?.data.version]);
  useEffect(() => {
    if (!quote || sessionId) return;
    const remaining = new Date(quote.expires_at).getTime() - Date.now();
    if (!Number.isFinite(remaining) || remaining <= 0) {
      setQuote(null);
      return;
    }
    const timer = setTimeout(
      () => {
        setQuote(null);
        setNotice("Your estimate expired. Review totals again.");
      },
      Math.min(remaining, 2147483647),
    );
    return () => clearTimeout(timer);
  }, [quote, sessionId]);
  const refresh = useCallback(async () => {
    if (sessionId) {
      await status.refetch();
      return;
    }
    setQuote(null);
    await cart.refetch();
  }, [sessionId, status.refetch, cart.refetch]);
  usePricingRefresh(refresh);
  useEffect(() => {
    if (paid)
      void client.invalidateQueries({
        predicate: (query) =>
          [
            "commerce-cart",
            "commerce-orders",
            "mobile-profile-orders",
            "mobile-profile-library",
            "fulfillment-library",
          ].includes(String(query.queryKey[0])),
      });
  }, [paid, client]);
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice("");
    try {
      await action();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Please try again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const addressValid =
    !!address.region.trim() &&
    !!address.postal_code.trim() &&
    (!physical ||
      (!!address.recipient.trim() &&
        !!address.line1.trim() &&
        !!address.city.trim()));
  async function review() {
    if (!token) {
      router.push("/login");
      return;
    }
    if (!addressValid) {
      setEditAddress(true);
      setNotice("Enter the required address details before reviewing totals.");
      return;
    }
    await run(async () => {
      setQuote(null);
      const result = (
        await commerce.quote({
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
        })
      ).data;
      if (result.cart_version !== cart.data?.data.version)
        throw Error(
          "Your cart changed. Return to your bag and review the items.",
        );
      requestKey.current = key();
      setQuote(result);
    });
  }
  async function openPayment(id: string) {
    const payment = (await commerce.payment(id)).data;
    if (payment.mode !== "sandbox")
      throw Error("Only sandbox payment sessions are supported.");
    if (!payment.hosted_url)
      throw Error(
        "The sandbox payment page is not available yet. Please retry.",
      );
    const url = new URL(payment.hosted_url);
    if (
      url.protocol !== "https:" ||
      url.hostname !== "checkout.stripe.com" ||
      url.username ||
      url.password ||
      url.port
    )
      throw Error("The payment provider returned an unexpected payment URL.");
    await WebBrowser.openBrowserAsync(payment.hosted_url);
    await client.invalidateQueries({ queryKey: ["commerce-session"] });
  }
  async function place() {
    if (
      !quote ||
      busy ||
      !token ||
      !quote.payment_channels_allowed.includes("stripe_sandbox_hosted")
    )
      return;
    if (Date.now() >= new Date(quote.expires_at).getTime()) {
      setQuote(null);
      setNotice("Your estimate expired. Review totals again.");
      return;
    }
    await run(async () => {
      const result = (await commerce.start(quote.quote_id, requestKey.current))
        .data;
      setSession(result);
      await openPayment(result.id);
      router.replace({
        pathname: "/shop/[...path]",
        params: { path: ["checkout", "payment"], session_id: result.id },
      });
    });
  }
  const money = (value: string | null | undefined) =>
    value == null ? "At checkout" : displayMoney(value, currency);
  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false, title: "Checkout" }} />
      <StatusBar style="light" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          s.page,
          { paddingBottom: Math.max(insets.bottom, 20) + 20 },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={cart.isRefetching || status.isRefetching}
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
            colors={["#005b5140", "#003c3760"]}
            style={StyleSheet.absoluteFill}
          />
          <View style={s.brand}>
            <View style={s.logoClip}>
              <Image
                source={logo}
                accessible={false}
                contentFit="contain"
                style={{ width: 80, height: 36 }}
              />
            </View>
            <View>
              <Text style={s.brandName}>Pine Book Publishing</Text>
              <Text style={s.tagline}>GOOD BOOKS. BRIGHTER DAYS.</Text>
            </View>
          </View>
          <Text accessibilityRole="header" style={s.title}>
            Checkout
          </Text>
          <Text style={s.subtitle}>Complete your order securely.</Text>
        </View>
        <View style={s.body}>
          <View style={s.sandbox}>
            <HomeIcon name="shield" size={16} />
            <Text style={s.sandboxText}>
              Sandbox checkout · no live charges
            </Text>
          </View>
          {!token ? (
            <View style={s.card}>
              <Text style={s.heading}>Sign in to complete your order</Text>
              <Text style={s.copy}>
                Your bag is saved. Sign in and verify your email before payment.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  router.push({
                    pathname: "/[authScreen]",
                    params: {
                      authScreen: "login",
                      next: "checkout",
                      ...(coupon ? { coupon } : {}),
                    },
                  })
                }
                style={s.primary}
              >
                <Text style={s.primaryText}>Sign In</Text>
              </Pressable>
            </View>
          ) : sessionId ? (
            <View style={s.card}>
              <SectionTitle
                icon={paid ? "check" : "lock"}
                title={paid ? "Payment Verified" : "Payment Status"}
              />
              {status.isPending ? (
                <ActivityIndicator
                  color="#008777"
                  accessibilityLabel="Checking payment status"
                />
              ) : null}
              <Text style={s.copy}>
                {paid
                  ? "Your sandbox payment has been verified by the server."
                  : current?.status === "cancelled"
                    ? "This checkout was cancelled."
                    : current?.status === "failed"
                      ? "Payment failed. Check the status before trying again."
                      : current?.status === "expired"
                        ? "This payment session has expired."
                        : "Your order is awaiting verified payment. Closing the payment page does not confirm a purchase."}
              </Text>
              {current?.order_number ? (
                <Text style={s.orderNumber}>{current.order_number}</Text>
              ) : null}
              {current?.failure_code ? (
                <Text style={s.error}>{current.failure_code}</Text>
              ) : null}
              {status.isError ? (
                <Text accessibilityRole="alert" style={s.error}>
                  Payment status could not be checked. Please retry.
                </Text>
              ) : null}
              {!paid &&
              current &&
              ["quoted", "payment_pending"].includes(current.status) ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open Stripe Sandbox Payment"
                  disabled={busy}
                  onPress={() => void run(() => openPayment(current.id))}
                  style={s.primary}
                >
                  <HomeIcon name="card" color="#fff" size={20} />
                  <Text style={s.primaryText}>Open Stripe Sandbox Payment</Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Check payment status"
                disabled={busy}
                onPress={() => void status.refetch()}
                style={s.secondary}
              >
                <Text style={s.secondaryText}>Check Payment Status</Text>
              </Pressable>
              {current?.order_id ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="View Order"
                  onPress={() =>
                    router.push({
                      pathname: "/shop/[...path]",
                      params: { path: ["orders", String(current.order_id)] },
                    })
                  }
                  style={s.secondary}
                >
                  <Text style={s.secondaryText}>View Order</Text>
                </Pressable>
              ) : null}
              {!paid &&
              current &&
              ["quoted", "payment_pending"].includes(current.status) ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Cancel unpaid checkout"
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      await commerce.cancel(current.id);
                      await status.refetch();
                      await client.invalidateQueries({
                        queryKey: ["commerce-cart"],
                      });
                    })
                  }
                  style={s.link}
                >
                  <Text style={s.linkText}>Cancel unpaid checkout</Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/shop/cart")}
                style={s.link}
              >
                <Text style={s.linkText}>Return to Cart</Text>
              </Pressable>
            </View>
          ) : cart.isPending ? (
            <ActivityIndicator
              color="#008777"
              accessibilityLabel="Loading checkout"
            />
          ) : cart.isError ? (
            <View style={s.card}>
              <Text accessibilityRole="alert" style={s.error}>
                Your cart couldn’t be loaded.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void refresh()}
                style={s.secondary}
              >
                <Text style={s.secondaryText}>Try Again</Text>
              </Pressable>
            </View>
          ) : !cart.data?.data.items.length ? (
            <View style={s.card}>
              <Text style={s.heading}>Your cart is empty</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/shop/search")}
                style={s.primary}
              >
                <Text style={s.primaryText}>Explore Books</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={s.card}>
                <SectionTitle
                  icon="pin"
                  title={physical ? "Shipping Address" : "Billing Location"}
                  action={() => {
                    setNotice("");
                    setEditAddress(true);
                  }}
                  actionLabel="Edit checkout address"
                />
                <View style={s.indent}>
                  {addressValid ? (
                    <>
                      <Text style={s.copy}>
                        {address.recipient || profile.data?.data.name}
                      </Text>
                      {physical ? (
                        <>
                          <Text style={s.copy}>
                            {address.line1}
                            {address.line2 ? ", " + address.line2 : ""}
                          </Text>
                          <Text style={s.copy}>
                            {address.city}, {address.region}{" "}
                            {address.postal_code}
                          </Text>
                        </>
                      ) : (
                        <Text style={s.copy}>
                          {address.region} {address.postal_code}
                        </Text>
                      )}
                      <Text style={s.copy}>
                        {market === "CA" ? "Canada" : "United States"}
                      </Text>
                    </>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Add checkout address"
                      onPress={() => setEditAddress(true)}
                      style={s.link}
                    >
                      <Text style={s.linkText}>
                        Add your{" "}
                        {physical ? "shipping address" : "billing location"}
                      </Text>
                      <HomeIcon name="plus" size={16} />
                    </Pressable>
                  )}
                </View>
              </View>
              <View style={s.card}>
                <SectionTitle
                  icon="mail"
                  title="Contact Information"
                  action={() => router.push("/account/profile")}
                  actionLabel="Edit contact information"
                />
                <View style={s.indent}>
                  <Text style={s.copy}>
                    {profile.data?.data.email ?? "Loading account email…"}
                  </Text>
                  {profile.isError ? (
                    <Text style={s.error}>
                      Account details unavailable. Refresh to retry.
                    </Text>
                  ) : profile.data && !profile.data.data.email_verified_at ? (
                    <Text style={s.error}>
                      Verify your email in account settings before payment.
                    </Text>
                  ) : null}
                </View>
              </View>
              <View style={s.card}>
                <SectionTitle icon="truck" title="Delivery Method" />
                <View style={s.indent}>
                  <View
                    accessibilityRole="radio"
                    accessibilityState={{ checked: true }}
                    aria-checked={true}
                    accessibilityLabel={
                      physical ? "Standard Shipping" : "Digital Library"
                    }
                    style={s.deliverySelected}
                  >
                    <View style={s.radioOn} />
                    <View style={{ flex: 1 }}>
                      <Text style={s.optionTitle}>
                        {physical ? "Standard Shipping" : "Digital Library"}
                      </Text>
                      <Text style={s.small}>
                        {physical
                          ? "Sandbox delivery estimate"
                          : "Access after verified payment"}
                      </Text>
                    </View>
                    <Text style={s.optionPrice}>
                      {physical
                        ? quote
                          ? money(quote.shipping)
                          : "Estimate"
                        : quote
                          ? money(quote.shipping)
                          : "—"}
                    </Text>
                  </View>
                  {physical ? (
                    <View
                      accessibilityRole="radio"
                      aria-checked={false}
                      aria-disabled={true}
                      accessibilityState={{ checked: false, disabled: true }}
                      accessibilityLabel="Express Shipping unavailable"
                      style={s.deliveryDisabled}
                    >
                      <View style={s.radioOff} />
                      <View style={{ flex: 1 }}>
                        <Text style={s.optionTitle}>Express Shipping</Text>
                        <Text style={s.small}>
                          Express delivery is unavailable for this order
                        </Text>
                      </View>
                      <Text style={s.small}>Unavailable</Text>
                    </View>
                  ) : null}
                </View>
              </View>
              <View style={s.card}>
                <SectionTitle icon="card" title="Payment Method" />
                <View style={s.indent}>
                  <View
                    accessibilityRole="radio"
                    accessibilityLabel="Card via Stripe Sandbox"
                    accessibilityState={{ checked: true }}
                    aria-checked={true}
                    style={s.deliverySelected}
                  >
                    <View style={s.radioOn} />
                    <View style={{ flex: 1 }}>
                      <Text style={s.optionTitle}>Credit / Debit Card</Text>
                      <Text style={s.small}>
                        Stripe sandbox · secure hosted payment
                      </Text>
                    </View>
                    <HomeIcon name="card" size={24} />
                  </View>
                  <Text style={s.paymentNote}>
                    Enter test card details on Stripe’s secure payment page.
                    Card numbers are never collected in this form.
                  </Text>
                </View>
              </View>
              <View style={s.card}>
                <View style={s.summaryHeader}>
                  <Text accessibilityRole="header" style={s.heading}>
                    Order Summary{" "}
                    <Text style={s.small}>
                      ({count} {count === 1 ? "item" : "items"})
                    </Text>
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Edit Cart"
                    onPress={() => router.push("/shop/cart")}
                    style={s.link}
                  >
                    <Text style={s.linkText}>Edit Cart</Text>
                    <HomeIcon name="chevron" size={16} />
                  </Pressable>
                </View>
                {cart.data.data.items.map((item) => {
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
                  return (
                    <View key={item.id} style={s.line}>
                      <BookCover book={book} width={42} />
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={s.bookTitle}>{item.title}</Text>
                        <Text style={s.small}>
                          {book.authors
                            .map((author) => author.name)
                            .join(", ") || item.seller}
                        </Text>
                        <Text style={s.format}>
                          {formatLabel[item.edition_format] ??
                            item.edition_format}
                        </Text>
                      </View>
                      <View style={{ gap: 7, alignItems: "flex-end" }}>
                        <Text style={s.linePrice}>
                          {money(item.line_total)}
                        </Text>
                        <Text style={s.small}>Qty: {item.quantity}</Text>
                      </View>
                    </View>
                  );
                })}
              </View>
              <View style={[s.card, s.couponRow]}>
                <HomeIcon name="tag" size={20} />
                <Text style={s.couponLabel}>Coupon Code</Text>
                <TextInput
                  accessibilityLabel="Coupon code"
                  placeholder="Enter code…"
                  placeholderTextColor="#83958f"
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
                  disabled={busy || !coupon.trim()}
                  onPress={() => void review()}
                  style={s.apply}
                >
                  <Text style={s.applyText}>Apply</Text>
                </Pressable>
              </View>
              <View style={s.card}>
                <Text accessibilityRole="header" style={s.heading}>
                  Order Total
                </Text>
                {(
                  [
                    [
                      "Subtotal (" +
                        count +
                        (count === 1 ? " item)" : " items)"),
                      quote?.subtotal ?? cart.data.data.subtotal,
                    ],
                    ["Shipping", quote?.shipping],
                    ["Estimated Tax", quote?.taxes],
                    ...(quote && Number(quote.discounts) > 0
                      ? [["Discounts", "-" + money(quote.discounts)]]
                      : []),
                  ] as (string | undefined)[][]
                ).map(([label, value]) => (
                  <View key={label} style={s.totalLine}>
                    <Text style={s.copy}>{label}</Text>
                    <Text style={s.copy}>
                      {label === "Discounts" ? value : money(value)}
                    </Text>
                  </View>
                ))}
                <View style={s.total}>
                  <Text style={s.heading}>{quote ? "Total" : "Subtotal"}</Text>
                  <Text style={s.totalPrice}>
                    {money(quote?.total ?? cart.data.data.subtotal)}
                  </Text>
                </View>
                {!quote ? (
                  <Text style={s.small}>
                    Review your address to calculate shipping, tax and
                    discounts.
                  </Text>
                ) : (
                  <Text style={s.small}>
                    Sandbox estimate. Final totals are confirmed before payment.
                  </Text>
                )}
              </View>
              {quote && !quote.payment_channels_allowed.length ? (
                <Text accessibilityRole="alert" style={s.policy}>
                  Digital or mixed-cart payments are currently unavailable in
                  the mobile app. You can keep these items in your cart.
                </Text>
              ) : null}
              <View style={s.benefits}>
                {(
                  [
                    ["shield", "Secure Payment", "Protected checkout"],
                    ["truck", "Delivery", "Address-based estimate"],
                    ["box", "Order Support", "Here to help"],
                  ] as const
                ).map(([icon, title, body]) => (
                  <View key={title} style={s.benefit}>
                    <HomeIcon name={icon} size={22} />
                    <View style={{ flexShrink: 1 }}>
                      <Text style={s.benefitTitle}>{title}</Text>
                      <Text style={s.small}>{body}</Text>
                    </View>
                  </View>
                ))}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Review Order"
                disabled={
                  busy || cart.data.data.items.some((item) => !item.available)
                }
                onPress={() => void review()}
                style={s.secondary}
              >
                <Text style={s.secondaryText}>
                  {quote ? "Refresh Order Total" : "Review Order Total"}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Place Order"
                disabled={
                  busy ||
                  !quote ||
                  !quote.payment_channels_allowed.includes(
                    "stripe_sandbox_hosted",
                  ) ||
                  !profile.data?.data.email_verified_at
                }
                onPress={() => void place()}
                style={[
                  s.primary,
                  (!quote ||
                    !quote.payment_channels_allowed.includes(
                      "stripe_sandbox_hosted",
                    ) ||
                    !profile.data?.data.email_verified_at) && { opacity: 0.5 },
                ]}
              >
                <LinearGradient
                  colors={["#006a60", "#109d8b"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={StyleSheet.absoluteFill}
                />
                {busy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <HomeIcon name="lock" size={20} color="#fff" />
                )}
                <Text style={s.primaryText}>Place Order</Text>
                <HomeIcon name="arrow" size={20} color="#fff" />
              </Pressable>
              <Text style={s.small}>
                Place Order creates a pending order and opens Stripe sandbox.
                Your order is confirmed only after the server verifies payment.
              </Text>
            </>
          )}
          {notice ? (
            <Text accessibilityRole="alert" style={s.notice}>
              {notice}
            </Text>
          ) : null}
          {busy ? (
            <Text accessibilityLiveRegion="polite" style={s.small}>
              Please wait…
            </Text>
          ) : null}
        </View>
      </ScrollView>
      <Modal
        visible={editAddress}
        transparent
        animationType={reduced ? "none" : "fade"}
        onRequestClose={() => setEditAddress(false)}
      >
        <View style={s.backdrop}>
          <View accessibilityViewIsModal style={s.modal}>
            <View style={s.summaryHeader}>
              <Text accessibilityRole="header" style={s.heading}>
                {physical ? "Shipping Address" : "Billing Location"}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close checkout form"
                onPress={() => setEditAddress(false)}
                style={s.edit}
              >
                <HomeIcon name="close" size={23} />
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={s.copy}>
                {market === "CA" ? "Canada" : "United States"} · {currency}
              </Text>
              {savedAddresses.data?.data
                .filter((item) => item.country === market)
                .map((item) => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Use saved address ${item.line1}`}
                    onPress={() => {
                      setAddress(addressFields(item, market));
                      setAddressChosen(true);
                      setQuote(null);
                      setEditAddress(false);
                    }}
                    style={s.saved}
                  >
                    <Text style={s.optionTitle}>{item.recipient}</Text>
                    <Text style={s.small}>
                      {item.line1}, {item.city}
                    </Text>
                  </Pressable>
                ))}
              {(physical
                ? [
                    "recipient",
                    "line1",
                    "line2",
                    "city",
                    "region",
                    "postal_code",
                  ]
                : ["region", "postal_code"]
              ).map((field) => (
                <View key={field} style={{ marginTop: 12 }}>
                  <Text style={s.fieldLabel}>{labels[field]}</Text>
                  <TextInput
                    accessibilityLabel={labels[field]}
                    value={address[field as keyof CommerceAddress] ?? ""}
                    onChangeText={(value) => {
                      setAddress((old) => ({ ...old, [field]: value }));
                      setAddressChosen(true);
                      setQuote(null);
                    }}
                    autoCapitalize={
                      field === "postal_code" ? "characters" : "words"
                    }
                    style={s.input}
                  />
                </View>
              ))}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Use this address"
                onPress={() => {
                  if (!addressValid) {
                    setNotice("Complete the required address fields.");
                    return;
                  }
                  setQuote(null);
                  setEditAddress(false);
                  setNotice("");
                }}
                style={s.primary}
              >
                <Text style={s.primaryText}>Use This Address</Text>
              </Pressable>
              <Text style={s.small}>
                Used for this checkout only; saved addresses are managed in your
                account.
              </Text>
              {editAddress && notice ? (
                <Text style={s.error}>{notice}</Text>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#f3f8f5" },
  page: { width: "100%", maxWidth: 600, alignSelf: "center" },
  hero: {
    paddingHorizontal: 22,
    paddingBottom: 21,
    backgroundColor: "#00675d",
    borderBottomLeftRadius: 23,
    borderBottomRightRadius: 23,
    overflow: "hidden",
  },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 20,
  },
  logoClip: { width: 28, height: 36, overflow: "hidden" },
  brandName: { fontFamily: "PineDisplay", fontSize: 18, color: "#fff9ec" },
  tagline: {
    fontFamily: "PineSans",
    fontSize: 6.5,
    color: "#fff4df",
    letterSpacing: 1.4,
    marginTop: 3,
  },
  title: {
    fontFamily: "PineDisplay",
    fontSize: 44,
    lineHeight: 54,
    color: "#fffbed",
  },
  subtitle: { fontFamily: "PineSans", fontSize: 13, color: "#eaf6ee" },
  body: { padding: 15, gap: 11 },
  card: {
    backgroundColor: "#fff",
    padding: 13,
    borderRadius: 15,
    gap: 8,
    boxShadow: "0px 3px 12px #153a4208",
  },
  sectionTitle: { flexDirection: "row", alignItems: "center", gap: 10 },
  sectionIcon: {
    width: 34,
    height: 34,
    borderRadius: 18,
    backgroundColor: "#e3f1eb",
    alignItems: "center",
    justifyContent: "center",
  },
  heading: {
    fontFamily: "PineDisplay",
    fontSize: 21,
    color: "#133640",
    flexShrink: 1,
  },
  edit: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 9,
    borderWidth: 1,
    borderColor: "#dbe6e2",
    borderRadius: 10,
    marginLeft: "auto",
  },
  editText: { fontFamily: "PineSans", fontSize: 11, color: "#294e58" },
  indent: { paddingLeft: 44, gap: 4 },
  copy: {
    fontFamily: "PineSans",
    fontSize: 12,
    lineHeight: 18,
    color: "#526f7b",
  },
  small: {
    fontFamily: "PineSans",
    fontSize: 9,
    lineHeight: 14,
    color: "#6c858d",
  },
  link: { flexDirection: "row", minHeight: 32, alignItems: "center", gap: 4 },
  linkText: {
    fontFamily: "PineSans",
    fontSize: 11,
    color: "#007a6e",
    fontWeight: "600",
  },
  deliverySelected: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#9fd5c7",
    backgroundColor: "#e9f5ef",
    padding: 10,
  },
  deliveryDisabled: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e1e9e5",
    padding: 10,
    marginTop: 4,
    opacity: 0.5,
  },
  radioOn: {
    width: 17,
    height: 17,
    borderRadius: 9,
    borderWidth: 5,
    borderColor: "#008777",
    backgroundColor: "#fff",
  },
  radioOff: {
    width: 17,
    height: 17,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: "#91aaa8",
  },
  optionTitle: {
    fontFamily: "PineSans",
    fontSize: 12,
    color: "#244651",
    fontWeight: "600",
  },
  optionPrice: {
    fontFamily: "PineSans",
    fontSize: 10,
    color: "#007164",
    fontWeight: "700",
  },
  paymentNote: {
    fontFamily: "PineSans",
    fontSize: 10,
    lineHeight: 15,
    color: "#65818a",
    marginTop: 4,
  },
  summaryHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 9,
    borderTopWidth: 1,
    borderTopColor: "#e4ece8",
  },
  bookTitle: {
    fontFamily: "PineDisplay",
    fontSize: 15,
    lineHeight: 18,
    color: "#173740",
  },
  format: {
    fontFamily: "PineSans",
    fontSize: 9,
    color: "#007769",
    alignSelf: "flex-start",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
    backgroundColor: "#e1f1e9",
  },
  linePrice: {
    fontFamily: "PineSans",
    fontWeight: "600",
    fontSize: 12,
    color: "#193f4c",
  },
  couponRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    padding: 10,
  },
  couponLabel: {
    fontFamily: "PineSans",
    fontSize: 11,
    color: "#234651",
    fontWeight: "600",
  },
  couponInput: {
    flex: 1,
    minWidth: 0,
    fontFamily: "PineSans",
    fontSize: 11,
    paddingHorizontal: 8,
    minHeight: 38,
    borderWidth: 1,
    borderColor: "#dae6df",
    borderRadius: 18,
    color: "#234e4b",
  },
  apply: {
    backgroundColor: "#008b7a",
    borderRadius: 21,
    minHeight: 38,
    paddingHorizontal: 12,
    justifyContent: "center",
  },
  applyText: {
    fontFamily: "PineSans",
    fontSize: 12,
    color: "#fff",
    fontWeight: "600",
  },
  totalLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  total: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: "#dce8e1",
    paddingTop: 9,
    marginTop: 2,
  },
  totalPrice: {
    fontFamily: "PineSans",
    fontSize: 25,
    fontWeight: "700",
    color: "#006e61",
  },
  primary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 51,
    borderRadius: 27,
    backgroundColor: "#008979",
    gap: 9,
    overflow: "hidden",
    marginTop: 5,
  },
  primaryText: {
    fontFamily: "PineSans",
    fontSize: 17,
    fontWeight: "600",
    color: "#fff",
  },
  secondary: {
    minHeight: 44,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#b9d6cb",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 15,
    marginTop: 5,
  },
  secondaryText: {
    fontFamily: "PineSans",
    fontSize: 13,
    color: "#00776a",
    fontWeight: "600",
  },
  benefits: { flexDirection: "row", gap: 6 },
  benefit: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    padding: 9,
    borderRadius: 11,
    backgroundColor: "#e2f0e9",
  },
  benefitTitle: {
    fontFamily: "PineSans",
    fontSize: 8,
    fontWeight: "600",
    color: "#234d56",
  },
  sandbox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  sandboxText: { fontFamily: "PineSans", fontSize: 10, color: "#498174" },
  error: {
    fontFamily: "PineSans",
    fontSize: 11,
    lineHeight: 17,
    color: "#ad4538",
  },
  notice: {
    fontFamily: "PineSans",
    fontSize: 12,
    lineHeight: 18,
    color: "#275a55",
    padding: 13,
    borderRadius: 12,
    backgroundColor: "#e1eee6",
  },
  policy: {
    fontFamily: "PineSans",
    fontSize: 11,
    lineHeight: 17,
    color: "#9b523b",
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#fff1e7",
  },
  orderNumber: {
    fontFamily: "PineSans",
    fontSize: 16,
    fontWeight: "700",
    color: "#006b61",
  },
  backdrop: {
    flex: 1,
    backgroundColor: "#003e35aa",
    justifyContent: "center",
    padding: 22,
  },
  modal: {
    width: "100%",
    maxWidth: 450,
    maxHeight: "85%",
    alignSelf: "center",
    backgroundColor: "#f9fcf9",
    borderRadius: 22,
    padding: 20,
    gap: 12,
  },
  fieldLabel: {
    fontFamily: "PineSans",
    fontSize: 12,
    color: "#335c63",
    marginBottom: 5,
  },
  input: {
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#cfdfd7",
    backgroundColor: "#fff",
    fontFamily: "PineSans",
    fontSize: 14,
    color: "#1c4848",
    padding: 11,
  },
  saved: {
    borderWidth: 1,
    borderColor: "#ccdfd3",
    borderRadius: 10,
    padding: 11,
    gap: 3,
    marginTop: 8,
  },
});
