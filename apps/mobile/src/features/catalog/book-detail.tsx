import { CartDrawer } from "@/features/commerce/cart-drawer";
import { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Stack, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Animated, {
  FadeInDown,
  useReducedMotion,
} from "react-native-reanimated";
import { displayMoney, type Book, type Edition } from "@books/api-client";
import { api, useAuth, usePreferences } from "@/services/api";
import { HomeIcon, type HomeIconName } from "@/features/home/icon";
import { ShelfSlider } from "@/features/home/shelf-slider";
import { PublicPricing } from "./pricing/display";
import { BookCover } from "./book-cover";
import room from "../../../assets/home/reading-header.png";

const formats: { label: string; formats: string[]; icon: HomeIconName }[] = [
  { label: "Paperback", formats: ["paperback"], icon: "book" },
  { label: "Hardcover", formats: ["hardcover"], icon: "book" },
  { label: "eBook", formats: ["pdf", "epub"], icon: "file" },
  { label: "Audiobook", formats: ["audiobook"], icon: "headphones" },
];
const labelFor = (edition: Edition) =>
  edition.edition_label ||
  {
    pdf: "eBook (PDF)",
    epub: "eBook (EPUB)",
    paperback: "Paperback",
    hardcover: "Hardcover",
    audiobook: "Audiobook",
  }[edition.edition_format];
const priceFor = (edition?: Edition) =>
  edition?.pricing?.display_price ?? edition?.amount;
const messageFor = (error: unknown) =>
  error instanceof Error ? error.message : "Please try again.";

export function BookDetailScreen({ slug }: { slug: string }) {
  const { width } = useWindowDimensions();
  const pageWidth = Math.min(width, 600);
  const coverWidth = (pageWidth - 52) * 0.42;
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const currency = usePreferences((s) => s.currency);
  const territory = usePreferences((s) => s.territory);
  const token = useAuth((s) => s.token);
  const client = useQueryClient();
  const [selectedSku, setSelectedSku] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [panel, setPanel] = useState<"editions" | "cover" | "details" | null>(
    null,
  );
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const bookQuery = useQuery({
    queryKey: ["mobile-book-detail", slug, currency, territory],
    queryFn: () =>
      api<{ data: Book }>(
        `books/${encodeURIComponent(slug)}?currency=${currency}&territory=${territory}`,
      ),
    refetchInterval: 30000,
  });
  const recommendations = useQuery({
    queryKey: ["mobile-book-recommendations", currency, territory],
    queryFn: () =>
      api<{ data: Book[] }>(
        `books?limit=12&currency=${currency}&territory=${territory}`,
      ),
  });
  const wishlist = useQuery({
    queryKey: ["mobile-detail-wishlist", token],
    queryFn: () => api<{ data: { id: number }[] }>("wishlist"),
    enabled: !!token,
  });
  const book = bookQuery.data?.data;
  const edition =
    book?.editions.find((e) => e.sku_id === selectedSku) ??
    book?.editions.find((e) => priceFor(e) != null) ??
    book?.editions[0];
  const amount = priceFor(edition);
  const saved =
    !!book && !!wishlist.data?.data.some((item) => item.id === book.id);
  const purchasable = !!edition && amount != null;
  const reviews = book?.reviews ?? [];
  const rating = reviews.length
    ? reviews.reduce((sum, review) => sum + review.stars, 0) / reviews.length
    : null;
  const back = () =>
    router.canGoBack() ? router.back() : router.replace("/shop");
  async function toggleWishlist() {
    if (!token) {
      router.push("/login");
      return;
    }
    if (!book || busy) return;
    setBusy(true);
    try {
      await api(saved ? `wishlist/items/${book.id}` : "wishlist/items", {
        method: saved ? "DELETE" : "POST",
        ...(saved ? {} : { body: JSON.stringify({ book_id: book.id }) }),
      });
      await client.invalidateQueries({ queryKey: ["mobile-detail-wishlist"] });
      setNotice(
        saved ? "Removed from your wishlist." : "Saved to your wishlist.",
      );
    } catch (error) {
      setNotice(messageFor(error));
    } finally {
      setBusy(false);
    }
  }
  async function addToCart() {
    if (!purchasable || !edition || busy) return;
    setBusy(true);
    try {
      await api("cart/items", {
        method: "POST",
        body: JSON.stringify({
          sku_id: edition.sku_id,
          quantity: 1,
          currency: edition.currency,
          market: territory,
        }),
      });
      setCartOpen(true);
      await client.invalidateQueries({ queryKey: ["commerce-cart"] });
    } catch (error) {
      setNotice(messageFor(error));
    } finally {
      setBusy(false);
    }
  }
  async function shareBook() {
    if (!book) return;
    try {
      await Share.share({
        title: book.title,
        message: `${book.title} — Pine Book Publishing\n${process.env.EXPO_PUBLIC_STOREFRONT_URL ?? "http://localhost:3000"}/books/${book.slug}`,
      });
    } catch {
      setNotice("Sharing is unavailable on this device.");
    }
  }
  return (
    <View style={s.root}>
      <CartDrawer visible={cartOpen} onClose={() => setCartOpen(false)} />
      <Stack.Screen
        options={{ headerShown: false, title: book?.title ?? "Book details" }}
      />
      <StatusBar style="light" />
      <View style={s.frame}>
        {bookQuery.isPending ? (
          <View style={s.loading}>
            <ActivityIndicator
              color="#008d80"
              accessibilityLabel="Loading book details"
            />
          </View>
        ) : !book ? (
          <View style={s.loading}>
            <Text style={s.heading}>This book couldn’t be loaded.</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void bookQuery.refetch()}
              style={s.link}
            >
              <Text style={s.linkText}>Try again</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={back} style={s.link}>
              <Text style={s.linkText}>Back to books</Text>
            </Pressable>
          </View>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              paddingBottom: Math.max(insets.bottom, 20) + 24,
            }}
            refreshControl={
              <RefreshControl
                refreshing={bookQuery.isRefetching}
                onRefresh={() => {
                  void bookQuery.refetch();
                  void wishlist.refetch();
                }}
                tintColor="#fff"
              />
            }
          >
            <View
              style={[s.hero, { paddingTop: Math.max(insets.top, 18) + 8 }]}
            >
              <Image
                source={room}
                contentFit="cover"
                accessible={false}
                style={StyleSheet.absoluteFill}
              />
              <LinearGradient
                colors={["#003e3baf", "#004f47d9", "#002b2cc9"]}
                style={StyleSheet.absoluteFill}
              />
              <View style={s.toolbar}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Back to books"
                  onPress={back}
                  style={s.back}
                >
                  <HomeIcon name="back" color="#fff" size={23} />
                </Pressable>
                <View style={{ flex: 1 }} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    saved ? "Remove from wishlist" : "Save to wishlist"
                  }
                  accessibilityState={{ selected: saved }}
                  disabled={busy}
                  onPress={() => void toggleWishlist()}
                  style={s.round}
                >
                  <HomeIcon
                    name="heart"
                    color="#fff"
                    size={24}
                    filled={saved}
                  />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Share book"
                  onPress={() => void shareBook()}
                  style={s.round}
                >
                  <HomeIcon name="share" color="#fff" size={22} />
                </Pressable>
              </View>
              <Animated.View
                entering={reduced ? undefined : FadeInDown.duration(450)}
                style={s.heroRow}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Enlarge book cover"
                  onPress={() => setPanel("cover")}
                  style={s.heroCover}
                >
                  <BookCover key={book.slug} book={book} width={coverWidth} />
                </Pressable>
                <View style={s.heroInfo}>
                  <Text
                    accessibilityRole="header"
                    style={[s.title, { fontSize: pageWidth < 370 ? 25 : 29 }]}
                  >
                    {book.title}
                  </Text>
                  <Text style={s.author}>
                    {book.authors.map((a) => a.name).join(", ")}
                  </Text>
                  {rating !== null ? (
                    <Text style={s.rating}>
                      {"★".repeat(Math.round(rating))}
                      <Text style={s.reviewText}>
                        {" "}
                        {rating.toFixed(1)} ({reviews.length} reviews)
                      </Text>
                    </Text>
                  ) : (
                    <Text style={s.reviewText}>No reader reviews yet</Text>
                  )}
                  <View style={s.chips}>
                    <Text style={s.heroChip}>Independent voices</Text>
                    {edition ? (
                      <Text style={s.heroChip}>{labelFor(edition)}</Text>
                    ) : null}
                  </View>
                  <Text style={s.heroPrice}>
                    {amount != null && edition
                      ? displayMoney(amount, edition.currency)
                      : "Price unavailable"}
                  </Text>
                  {edition?.pricing?.base_price &&
                  Number(edition.pricing.base_price) > Number(amount) ? (
                    <Text style={s.oldPrice}>
                      {displayMoney(
                        edition.pricing.base_price,
                        edition.currency,
                      )}
                    </Text>
                  ) : null}
                </View>
              </Animated.View>
            </View>
            <View style={s.body}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={s.gallery}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="View cover"
                  onPress={() => setPanel("cover")}
                  style={[s.thumbnail, s.activeThumbnail]}
                >
                  <BookCover book={book} width={52} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Read book synopsis"
                  onPress={() => setExpanded(true)}
                  style={[s.thumbnail, s.quoteTile]}
                >
                  <HomeIcon name="book" size={26} />
                  <Text style={s.tileText}>A story for your next chapter.</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="View edition details"
                  onPress={() => setPanel("details")}
                  style={[s.thumbnail, s.detailTile]}
                >
                  <HomeIcon name="file" size={28} />
                  <Text style={s.tileText}>Explore this edition</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Read author information"
                  onPress={() => setPanel("details")}
                  style={[s.thumbnail, s.quoteTile]}
                >
                  <HomeIcon name="leaf" size={26} />
                  <Text style={s.tileText}>
                    {book.authors.map((a) => a.name).join(", ")}
                  </Text>
                </Pressable>
              </ScrollView>
              <View style={s.sectionRow}>
                <Text accessibilityRole="header" style={s.heading}>
                  Select Format
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Compare editions"
                  onPress={() => setPanel("editions")}
                  style={s.link}
                >
                  <Text style={s.linkText}>Compare Editions</Text>
                  <HomeIcon name="chevron" size={16} />
                </Pressable>
              </View>
              <View style={s.formats}>
                {formats.map((format) => {
                  const options = book.editions.filter((e) =>
                    format.formats.includes(e.edition_format),
                  );
                  const option =
                    options.find((e) => e.sku_id === edition?.sku_id) ??
                    options[0];
                  const selected =
                    !!option && option.sku_id === edition?.sku_id;
                  const price = priceFor(option);
                  return (
                    <Pressable
                      key={format.label}
                      accessibilityRole="radio"
                      aria-checked={selected}
                      accessibilityLabel={format.label}
                      accessibilityState={{
                        checked: selected,
                        disabled: !option,
                      }}
                      disabled={!option}
                      onPress={() => {
                        setSelectedSku(option.sku_id);
                        setNotice("");
                      }}
                      style={[
                        s.format,
                        selected && s.selectedFormat,
                        !option && s.unavailable,
                      ]}
                    >
                      <HomeIcon
                        name={format.icon}
                        size={27}
                        color={selected ? "#007c72" : "#173d4a"}
                      />
                      <Text style={s.formatLabel}>{format.label}</Text>
                      <Text
                        style={[
                          s.formatPrice,
                          selected && { color: "#007c72" },
                        ]}
                      >
                        {price != null && option
                          ? displayMoney(price, option.currency)
                          : option
                            ? "Unpriced"
                            : "Unavailable"}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Add to Cart"
                accessibilityState={{ disabled: !purchasable || busy }}
                disabled={!purchasable || busy}
                onPress={() => void addToCart()}
                style={({ pressed }) => [
                  s.cart,
                  { opacity: pressed || busy ? 0.7 : 1 },
                ]}
              >
                <LinearGradient
                  colors={["#00665e", "#159e8e"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={s.cartGradient}
                >
                  <HomeIcon name="bag" size={20} color="#fff" />
                  <Text style={s.cartLabel}>
                    {busy ? "Please wait…" : "Add to Cart"}
                  </Text>
                </LinearGradient>
              </Pressable>
              {!purchasable || edition?.fulfillment_method === "digital" ? (
                <Text style={s.purchaseNote}>
                  {edition?.fulfillment_method === "digital"
                    ? "You can save this eBook in your cart. Digital checkout is currently unavailable in the app. Purchased books appear in your library."
                    : "This edition is currently unavailable to purchase."}
                </Text>
              ) : null}
              {notice ? (
                <View accessibilityRole="alert" style={s.notice}>
                  <Text style={s.noticeText}>{notice}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Dismiss notification"
                    onPress={() => setNotice("")}
                  >
                    <HomeIcon name="close" size={18} />
                  </Pressable>
                </View>
              ) : null}
              <View style={s.benefits}>
                {(
                  [
                    [
                      "truck",
                      "Delivery",
                      edition?.fulfillment_method === "digital"
                        ? "Your digital library"
                        : "Options at checkout",
                    ],
                    ["box", "Order support", "Here when you need us"],
                    ["shield", "Secure checkout", "Protected information"],
                  ] as const
                ).map(([icon, title, text]) => (
                  <View key={title} style={s.benefit}>
                    <View style={s.benefitIcon}>
                      <HomeIcon name={icon} size={22} />
                    </View>
                    <Text style={s.benefitTitle}>{title}</Text>
                    <Text style={s.benefitText}>{text}</Text>
                  </View>
                ))}
              </View>
              <View style={s.sectionRow}>
                <Text accessibilityRole="header" style={s.heading}>
                  About This Book
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    expanded
                      ? "See less about this book"
                      : "See more about this book"
                  }
                  onPress={() => setExpanded(!expanded)}
                  style={s.link}
                >
                  <Text style={s.linkText}>
                    {expanded ? "See Less" : "See More"}
                  </Text>
                  <HomeIcon name="chevron" size={15} />
                </Pressable>
              </View>
              <Text style={s.synopsis} numberOfLines={expanded ? undefined : 6}>
                {book.synopsis || "A new story waiting to be discovered."}
              </Text>
              <View style={s.tags}>
                <Text style={s.tag}>Independent author</Text>
                {book.language ? (
                  <Text style={s.tag}>{book.language.toUpperCase()}</Text>
                ) : null}
                {book.editions.map((e) => (
                  <Text key={e.sku_id} style={s.tag}>
                    {labelFor(e)}
                  </Text>
                ))}
              </View>
              <View style={s.divider} />
              <View style={s.sectionRow}>
                <Text accessibilityRole="header" style={s.heading}>
                  You May Also Like
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push("/shop/search")}
                  style={s.link}
                >
                  <Text style={s.linkText}>See All</Text>
                  <HomeIcon name="chevron" size={16} />
                </Pressable>
              </View>
              {recommendations.isError ? (
                <Text style={s.muted}>Recommendations couldn’t be loaded.</Text>
              ) : (
                <ShelfSlider
                  label="recommended books"
                  step={225}
                  contentContainerStyle={{ gap: 18, paddingVertical: 8 }}
                >
                  {(recommendations.data?.data ?? [])
                    .filter((item) => item.id !== book.id)
                    .map((item) => (
                      <Pressable
                        key={item.id}
                        accessibilityRole="button"
                        accessibilityLabel={`View ${item.title}`}
                        onPress={() =>
                          router.push({
                            pathname: "/shop/[...path]",
                            params: { path: ["books", item.slug] },
                          })
                        }
                        style={s.recommendation}
                      >
                        <BookCover book={item} width={54} />
                        <View style={{ flex: 1, gap: 5 }}>
                          <Text numberOfLines={2} style={s.recommendationTitle}>
                            {item.title}
                          </Text>
                          <Text numberOfLines={1} style={s.muted}>
                            {item.authors.map((a) => a.name).join(", ")}
                          </Text>
                          <Text style={s.recommendationPrice}>
                            {priceFor(item.editions[0]) != null
                              ? displayMoney(
                                  priceFor(item.editions[0])!,
                                  item.editions[0].currency,
                                )
                              : "View editions"}
                          </Text>
                        </View>
                      </Pressable>
                    ))}
                </ShelfSlider>
              )}
            </View>
          </ScrollView>
        )}
      </View>
      <Modal
        visible={panel !== null}
        transparent
        animationType={reduced ? "none" : "fade"}
        onRequestClose={() => setPanel(null)}
      >
        <View style={s.backdrop}>
          <View accessibilityViewIsModal style={s.modal}>
            <View style={s.sectionRow}>
              <Text accessibilityRole="header" style={s.heading}>
                {panel === "cover"
                  ? "Book Cover"
                  : panel === "editions"
                    ? "Compare Editions"
                    : "Edition Details"}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close book details"
                onPress={() => setPanel(null)}
                style={s.link}
              >
                <HomeIcon name="close" size={24} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: 15 }}>
              {book && panel === "cover" ? (
                <View style={{ alignItems: "center" }}>
                  <BookCover
                    book={book}
                    width={Math.min(pageWidth - 100, 260)}
                  />
                </View>
              ) : book ? (
                <>
                  {book.editions.map((item) => (
                    <Pressable
                      key={item.sku_id}
                      accessibilityRole="button"
                      accessibilityLabel={`Choose ${labelFor(item)}`}
                      onPress={() => {
                        setSelectedSku(item.sku_id);
                        setPanel(null);
                        setNotice("");
                      }}
                      style={s.editionRow}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={s.recommendationTitle}>
                          {labelFor(item)}
                        </Text>
                        <Text style={s.muted}>
                          {item.seller}
                          {item.isbn ? ` · ISBN ${item.isbn}` : ""}
                        </Text>
                      </View>
                      <Text style={s.recommendationPrice}>
                        {priceFor(item) != null
                          ? displayMoney(priceFor(item)!, item.currency)
                          : "Unpriced"}
                      </Text>
                    </Pressable>
                  ))}
                  {panel === "details" && edition ? (
                    <PublicPricing key={edition.sku_id} sku={edition.sku_id} />
                  ) : null}
                </>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#f5f9f7" },
  frame: { flex: 1, width: "100%", maxWidth: 600, alignSelf: "center" },
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 15,
  },
  hero: {
    overflow: "hidden",
    paddingHorizontal: 19,
    paddingBottom: 27,
    borderBottomLeftRadius: 35,
    borderBottomRightRadius: 35,
    backgroundColor: "#004e47",
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 9,
  },
  back: { width: 38, minHeight: 44, justifyContent: "center" },
  round: {
    width: 40,
    height: 40,
    borderRadius: 22,
    backgroundColor: "#003e3e70",
    borderWidth: 1,
    borderColor: "#b8dad65a",
    alignItems: "center",
    justifyContent: "center",
  },
  heroRow: { flexDirection: "row", alignItems: "center", gap: 17 },
  heroCover: { borderRadius: 4, boxShadow: "5px 12px 18px #001b2670" },
  heroInfo: { flex: 1, gap: 10, paddingVertical: 8 },
  title: { fontFamily: "PineDisplay", color: "#fffaf0", lineHeight: 33 },
  author: {
    fontFamily: "PineSans",
    fontSize: 15,
    color: "#f7faf7",
    lineHeight: 21,
  },
  rating: { color: "#ff963c", fontSize: 15, lineHeight: 21 },
  reviewText: {
    fontFamily: "PineSans",
    fontSize: 11,
    color: "#c3d8d5",
    lineHeight: 17,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  heroChip: {
    fontFamily: "PineSans",
    color: "#edfffa",
    backgroundColor: "#008a7cbb",
    fontSize: 10,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
  },
  heroPrice: {
    fontFamily: "PineSans",
    fontWeight: "700",
    color: "#fffdf3",
    fontSize: 25,
    lineHeight: 31,
  },
  oldPrice: {
    color: "#c4d0ca",
    fontSize: 14,
    textDecorationLine: "line-through",
  },
  body: { paddingHorizontal: 19 },
  gallery: { gap: 9, paddingVertical: 17 },
  thumbnail: {
    width: 77,
    height: 88,
    overflow: "hidden",
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e0e9e4",
  },
  activeThumbnail: {
    backgroundColor: "#d6eee5",
    borderWidth: 2,
    borderColor: "#008f82",
  },
  quoteTile: { backgroundColor: "#eae8d8", padding: 7, gap: 6 },
  detailTile: { backgroundColor: "#d8e9e2", padding: 7, gap: 6 },
  tileText: {
    fontFamily: "PineDisplay",
    textAlign: "center",
    fontSize: 12,
    color: "#163d40",
  },
  sectionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    marginTop: 2,
    marginBottom: 12,
  },
  heading: {
    fontFamily: "PineDisplay",
    fontSize: 23,
    color: "#123842",
    flexShrink: 1,
  },
  link: { flexDirection: "row", alignItems: "center", gap: 3, minHeight: 44 },
  linkText: {
    fontFamily: "PineSans",
    color: "#00796f",
    fontSize: 11,
    fontWeight: "600",
  },
  formats: { flexDirection: "row", gap: 7, marginBottom: 15 },
  format: {
    flex: 1,
    minHeight: 104,
    borderRadius: 12,
    backgroundColor: "#f0f4f3",
    borderWidth: 1,
    borderColor: "#e0e7e7",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    gap: 7,
  },
  selectedFormat: { borderColor: "#00968a", backgroundColor: "#e1f2ec" },
  unavailable: { opacity: 0.45 },
  formatLabel: { fontFamily: "PineSans", fontSize: 11, color: "#153c47" },
  formatPrice: {
    fontFamily: "PineSans",
    fontWeight: "700",
    fontSize: 12,
    color: "#153c47",
  },
  cart: { borderRadius: 35, overflow: "hidden", marginBottom: 10 },
  cartGradient: {
    minHeight: 46,
    flexDirection: "row",
    gap: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  cartLabel: {
    fontFamily: "PineSans",
    fontSize: 16,
    fontWeight: "600",
    color: "#fff",
  },
  purchaseNote: {
    fontFamily: "PineSans",
    fontSize: 11,
    lineHeight: 17,
    color: "#607b80",
    marginBottom: 10,
  },
  notice: {
    backgroundColor: "#dcefe7",
    padding: 12,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 12,
  },
  noticeText: {
    flex: 1,
    color: "#005f56",
    fontFamily: "PineSans",
    fontSize: 13,
  },
  benefits: {
    flexDirection: "row",
    gap: 8,
    borderRadius: 15,
    backgroundColor: "#eaf2ef",
    padding: 12,
    marginVertical: 10,
  },
  benefit: { flex: 1, alignItems: "center", gap: 5 },
  benefitIcon: {
    width: 35,
    height: 35,
    borderRadius: 20,
    backgroundColor: "#f9fcfa",
    alignItems: "center",
    justifyContent: "center",
  },
  benefitTitle: {
    fontFamily: "PineSans",
    fontSize: 10,
    color: "#143a44",
    fontWeight: "600",
  },
  benefitText: {
    fontFamily: "PineSans",
    fontSize: 9,
    color: "#687f84",
    textAlign: "center",
    lineHeight: 13,
  },
  synopsis: {
    fontFamily: "PineSans",
    fontSize: 14,
    lineHeight: 22,
    color: "#506571",
  },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 9, marginVertical: 18 },
  tag: {
    fontFamily: "PineSans",
    fontSize: 11,
    color: "#00675e",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: "#e0f0eb",
  },
  divider: { height: 1, backgroundColor: "#dbe7e3", marginBottom: 10 },
  recommendation: {
    width: 207,
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
  },
  recommendationTitle: {
    fontFamily: "PineSans",
    fontSize: 12,
    fontWeight: "600",
    color: "#193b44",
    lineHeight: 17,
  },
  recommendationPrice: {
    fontFamily: "PineSans",
    fontSize: 12,
    fontWeight: "700",
    color: "#006b61",
  },
  muted: {
    fontFamily: "PineSans",
    fontSize: 10,
    lineHeight: 15,
    color: "#6c8287",
  },
  backdrop: {
    flex: 1,
    backgroundColor: "#002a2ab0",
    justifyContent: "center",
    padding: 22,
  },
  modal: {
    width: "100%",
    maxWidth: 460,
    maxHeight: "85%",
    alignSelf: "center",
    padding: 20,
    borderRadius: 24,
    backgroundColor: "#f7faf8",
  },
  editionRow: {
    flexDirection: "row",
    padding: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#dbe8e2",
    alignItems: "center",
    gap: 12,
  },
});
