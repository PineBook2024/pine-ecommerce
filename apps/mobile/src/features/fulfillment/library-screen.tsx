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
  useWindowDimensions,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Stack, router, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import Animated, {
  FadeInDown,
  useReducedMotion,
} from "react-native-reanimated";
import {
  fulfillmentClient,
  type Book,
  type DigitalEntitlement,
} from "@books/api-client";
import { api, useAuth } from "@/services/api";
import { Download } from "@/components/download";
import { HomeIcon } from "@/features/home/icon";
import { BookCover } from "@/features/catalog/book-cover";
import { usePricingRefresh } from "@/features/seller-pricing/hooks";
import banner from "../../../assets/home/reading-header.png";

const client = fulfillmentClient(api);
const tabs = [
  "All Books",
  "eBooks",
  "Audiobooks",
  "Downloaded",
  "Wishlist",
] as const;
type Tab = (typeof tabs)[number];
type WishlistItem = { id: number; title: string; slug: string };
function formatName(format: string) {
  return format === "audiobook"
    ? "Audiobook"
    : format === "pdf"
      ? "PDF"
      : format === "epub"
        ? "eBook"
        : format.toUpperCase();
}
function EditionCard({
  edition,
  onOptions,
}: {
  edition: DigitalEntitlement;
  onOptions: () => void;
}) {
  const { width } = useWindowDimensions();
  const coverWidth = Math.max(70, Math.min(105, width * 0.25));
  const metadata = useQuery({
    queryKey: ["library-book-metadata", edition.edition_id, edition.title],
    queryFn: () =>
      api<{ data: Book[] }>(
        `books?${new URLSearchParams({ q: edition.title, limit: "20" })}`,
      ),
    staleTime: 300000,
    select: (response) =>
      response.data.find((book) =>
        book.editions.some((value) => value.edition_id === edition.edition_id),
      ),
  });
  const book = metadata.data;
  const fallback: Book = {
    id: edition.edition_id,
    title: edition.title,
    slug: "",
    synopsis: "",
    status: "",
    authors: [],
    editions: [],
  };
  const audio = edition.edition_format === "audiobook";
  return (
    <View style={s.card}>
      <View style={s.cover}>
        <BookCover
          key={book?.cover_url ?? edition.id}
          book={book ?? fallback}
          width={coverWidth}
        />
      </View>
      <View style={s.cardBody}>
        <View style={s.cardTop}>
          <View style={{ flex: 1, gap: 3 }}>
            <Text accessibilityRole="header" style={s.bookTitle}>
              {edition.title}
            </Text>
            <Text style={s.author}>
              {book?.authors.map((author) => author.name).join(", ") ||
                "Purchased edition"}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Options for ${edition.title}`}
            onPress={onOptions}
            style={s.options}
          >
            <Text style={s.dots}>⋮</Text>
          </Pressable>
        </View>
        <View style={s.badges}>
          <View style={[s.pill, edition.edition_format === "pdf" && s.pdfPill]}>
            <HomeIcon
              name={audio ? "headphones" : "file"}
              size={15}
              color={edition.edition_format === "pdf" ? "#b73e42" : "#00766b"}
            />
            <Text
              style={[
                s.pillText,
                edition.edition_format === "pdf" && { color: "#b73e42" },
              ]}
            >
              {formatName(edition.edition_format)}
            </Text>
          </View>
          <View style={s.pill}>
            <Text style={s.pillText}>
              {edition.status === "active" ? "Purchased" : "Access revoked"}
            </Text>
          </View>
        </View>
        <View style={{ flex: 1, minHeight: 4 }} />
        {edition.download_allowed ? (
          <Download
            id={edition.id}
            renderButton={({ busy, onPress }) => (
              <View style={s.cardActions}>
                <Text style={[s.status, { flex: 1 }]}>Ready to enjoy</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${edition.title}`}
                  disabled={busy}
                  onPress={onPress}
                  style={[s.open, busy && { opacity: 0.6 }]}
                >
                  <LinearGradient
                    colors={["#006d64", "#009d8a"]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={s.openGradient}
                  >
                    {busy ? (
                      <ActivityIndicator size="small" color="white" />
                    ) : (
                      <HomeIcon
                        name={
                          audio
                            ? "headphones"
                            : edition.edition_format === "pdf"
                              ? "file"
                              : "book"
                        }
                        size={17}
                        color="white"
                      />
                    )}
                    <Text style={s.openText}>
                      {busy ? "Preparing…" : "Open edition"}
                    </Text>
                  </LinearGradient>
                </Pressable>
              </View>
            )}
          />
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/account/support")}
            style={s.help}
          >
            <Text style={s.pillText}>Get help with access</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

export function LibraryScreen({ id }: { id?: number }) {
  const { token } = useAuth();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [tab, setTab] = useState<Tab>("All Books");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<DigitalEntitlement | null>(null);
  const [filters, setFilters] = useState(false);
  const [activeOnly, setActiveOnly] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const listing = useInfiniteQuery({
    queryKey: ["fulfillment-library", token, q, activeOnly],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      client.library(
        new URLSearchParams({
          page: String(pageParam),
          q,
          ...(activeOnly ? { status: "active" } : {}),
        }).toString(),
      ),
    getNextPageParam: (page) =>
      page.data.current_page < page.data.last_page
        ? page.data.current_page + 1
        : undefined,
    enabled: !!token && !id && tab !== "Wishlist" && tab !== "Downloaded",
  });
  const detail = useQuery({
    queryKey: ["fulfillment-entitlement", token, id],
    queryFn: () => client.entitlement(id!),
    enabled: !!token && !!id,
  });
  const wishlist = useQuery({
    queryKey: ["mobile-library-wishlist", token],
    queryFn: () => api<{ data: WishlistItem[] }>("wishlist"),
    enabled: !!token && tab === "Wishlist",
  });
  const refresh = useCallback(
    () =>
      token
        ? id
          ? detail.refetch()
          : tab === "Wishlist"
            ? wishlist.refetch()
            : listing.refetch()
        : Promise.resolve(),
    [token, id, tab, detail.refetch, wishlist.refetch, listing.refetch],
  );
  usePricingRefresh(refresh);
  const current = id ? detail : tab === "Wishlist" ? wishlist : listing;
  const rows = (
    id
      ? detail.data
        ? [detail.data.data]
        : []
      : (listing.data?.pages.flatMap((page) => page.data.data) ?? [])
  ).filter((edition) =>
    tab === "eBooks"
      ? ["pdf", "epub"].includes(edition.edition_format)
      : tab === "Audiobooks"
        ? edition.edition_format === "audiobook"
        : true,
  );
  const wishRows =
    wishlist.data?.data.filter((item) =>
      item.title.toLowerCase().includes(search.trim().toLowerCase()),
    ) ?? [];
  const empty =
    tab === "Downloaded" ||
    (tab === "Wishlist" ? !wishRows.length : !rows.length);
  return (
    <View style={s.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 100 + insets.bottom }}
        refreshControl={
          <RefreshControl
            refreshing={current.isRefetching}
            onRefresh={() => void refresh()}
            tintColor="#008e7f"
          />
        }
        keyboardShouldPersistTaps="handled"
      >
        <View style={[s.hero, { paddingTop: insets.top + 38 }]}>
          <Image
            source={banner}
            contentFit="cover"
            contentPosition="right center"
            style={StyleSheet.absoluteFill}
            accessible={false}
          />
          <LinearGradient
            colors={["#005a50e6", "#00483f00"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
          <Text accessibilityRole="header" style={s.title}>
            My Library
          </Text>
          <Text style={s.subtitle}>Your Books. Always{"\n"}With You.</Text>
          <View style={s.search}>
            <HomeIcon name="search" size={23} color="#153f49" />
            <TextInput
              accessibilityLabel="Search your library"
              placeholder="Search your library…"
              placeholderTextColor="#82979d"
              value={search}
              onChangeText={setSearch}
              maxLength={120}
              style={s.searchInput}
              autoCorrect={false}
              returnKeyType="search"
            />
            {search ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear library search"
                onPress={() => setSearch("")}
                style={s.clear}
              >
                <HomeIcon name="close" size={16} />
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Library filters"
              onPress={() => setFilters(true)}
              style={s.filter}
            >
              <HomeIcon name="filter" size={22} />
            </Pressable>
          </View>
        </View>
        {!id ? (
          <View
            style={s.tabs}
            accessibilityRole="tablist"
            accessibilityLabel="Library categories"
          >
            {tabs.map((value) => (
              <Pressable
                key={value}
                accessibilityRole="tab"
                accessibilityState={{ selected: value === tab }}
                onPress={() => setTab(value)}
                style={[s.tab, tab === value && s.activeTab]}
              >
                <Text style={[s.tabText, tab === value && { color: "white" }]}>
                  {value}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace("/account/library")}
            style={s.back}
          >
            <HomeIcon name="back" size={17} />
            <Text style={s.tabText}>All your books</Text>
          </Pressable>
        )}
        <View style={s.list}>
          {!token ? (
            <View style={s.empty}>
              <HomeIcon name="book" size={38} />
              <Text style={s.emptyTitle}>Your next chapter starts here</Text>
              <Text style={s.description}>
                Sign in to access your purchased books.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/login")}
                style={s.primary}
              >
                <Text style={s.white}>Sign in</Text>
              </Pressable>
            </View>
          ) : tab !== "Downloaded" && current.isPending ? (
            <ActivityIndicator color="#008678" style={{ padding: 45 }} />
          ) : tab !== "Downloaded" && current.isError ? (
            <View style={s.empty}>
              <HomeIcon name="book" size={32} />
              <Text style={s.emptyTitle}>Couldn’t load your library</Text>
              <Text style={s.description}>
                Check your connection and try again.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void refresh()}
                style={s.primary}
              >
                <Text style={s.white}>Try again</Text>
              </Pressable>
            </View>
          ) : (
            <>
              {empty ? (
                <View style={s.empty}>
                  <View style={s.emptyIcon}>
                    <HomeIcon
                      name={
                        tab === "Downloaded"
                          ? "download"
                          : tab === "Wishlist"
                            ? "heart"
                            : "book"
                      }
                      size={34}
                    />
                  </View>
                  <Text style={s.emptyTitle}>
                    {tab === "Downloaded"
                      ? "Your books, on your device"
                      : search
                        ? "No matching books"
                        : tab === "Wishlist"
                          ? "Make room for your next read"
                          : "Your reading journey awaits"}
                  </Text>
                  <Text style={s.description}>
                    {tab === "Downloaded"
                      ? "Open a purchased edition to save it with your device controls. Saved files are managed in your device’s Files or reading app; this library doesn’t track them."
                      : search
                        ? "Try another title or clear your search."
                        : tab === "Wishlist"
                          ? "Books you save to your wishlist will appear here."
                          : "Your purchased digital books will appear here."}
                  </Text>
                  {!search && tab !== "Downloaded" ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => router.push("/shop/search")}
                      style={s.primary}
                    >
                      <Text style={s.white}>Discover books</Text>
                      <HomeIcon name="arrow" color="white" size={17} />
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
              {tab === "Wishlist"
                ? wishRows.map((item) => (
                    <Pressable
                      key={item.id}
                      accessibilityRole="button"
                      accessibilityLabel={`View ${item.title}`}
                      onPress={() =>
                        router.push(`/shop/books/${item.slug}` as Href)
                      }
                      style={s.wish}
                    >
                      <View style={s.emptyIcon}>
                        <HomeIcon name="heart" size={25} />
                      </View>
                      <Text style={[s.bookTitle, { flex: 1 }]}>
                        {item.title}
                      </Text>
                      <HomeIcon name="chevron" size={20} />
                    </Pressable>
                  ))
                : tab !== "Downloaded"
                  ? rows.map((edition, index) => (
                      <Animated.View
                        key={edition.id}
                        entering={
                          reduced
                            ? undefined
                            : FadeInDown.delay(
                                Math.min(index, 5) * 40,
                              ).duration(300)
                        }
                      >
                        <EditionCard
                          edition={edition}
                          onOptions={() => setSelected(edition)}
                        />
                      </Animated.View>
                    ))
                  : null}
              {!id &&
              tab !== "Wishlist" &&
              tab !== "Downloaded" &&
              listing.hasNextPage ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={listing.isFetchingNextPage}
                  onPress={() => void listing.fetchNextPage()}
                  style={s.load}
                >
                  <Text style={s.tabText}>
                    {listing.isFetchingNextPage
                      ? "Loading…"
                      : "Load more books"}
                  </Text>
                </Pressable>
              ) : null}
            </>
          )}
        </View>
      </ScrollView>
      <View
        style={[s.nav, { paddingBottom: Math.max(insets.bottom, 10) }]}
        accessibilityRole="tablist"
        accessibilityLabel="Main navigation"
      >
        {(
          [
            { label: "Home", icon: "home", href: "/shop" },
            { label: "Explore", icon: "search", href: "/shop/search" },
            { label: "Bag", icon: "bag", href: "/shop/cart" },
            { label: "Library", icon: "book", href: "/account/library" },
            {
              label: "Profile",
              icon: "user",
              href: token ? "/account" : "/login",
            },
          ] as const
        ).map((item) => (
          <Pressable
            key={item.label}
            accessibilityRole="tab"
            accessibilityState={{ selected: item.icon === "book" }}
            onPress={() => {
              if (item.icon !== "book") router.push(item.href);
            }}
            style={s.navItem}
          >
            <HomeIcon
              name={item.icon}
              size={25}
              color={item.icon === "book" ? "#008779" : "#647d87"}
              filled={item.icon === "book"}
            />
            <Text
              style={[s.navText, item.icon === "book" && { color: "#008173" }]}
            >
              {item.label}
            </Text>
          </Pressable>
        ))}
      </View>
      <Modal
        visible={!!selected || filters}
        transparent
        animationType={reduced ? "none" : "fade"}
        onRequestClose={() => {
          setSelected(null);
          setFilters(false);
        }}
      >
        <View style={s.overlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss library dialog"
            style={StyleSheet.absoluteFill}
            onPress={() => {
              setSelected(null);
              setFilters(false);
            }}
          />
          <View style={s.dialog} accessibilityViewIsModal>
            <View style={s.dialogTop}>
              <Text accessibilityRole="header" style={s.emptyTitle}>
                {filters ? "Your library, your way" : selected?.title}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close library dialog"
                onPress={() => {
                  setSelected(null);
                  setFilters(false);
                }}
                style={s.clear}
              >
                <HomeIcon name="close" size={22} />
              </Pressable>
            </View>
            {filters ? (
              <>
                <Text style={s.description}>
                  Choose the editions you want to see.
                </Text>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: activeOnly }}
                  onPress={() => setActiveOnly(!activeOnly)}
                  style={s.filterOption}
                >
                  <Text style={s.author}>Active purchases only</Text>
                  <HomeIcon name={activeOnly ? "check" : "plus"} size={22} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setFilters(false)}
                  style={s.primary}
                >
                  <Text style={s.white}>Done</Text>
                </Pressable>
              </>
            ) : selected ? (
              <>
                <Text style={s.author}>
                  {formatName(selected.edition_format)} ·{" "}
                  {selected.status === "active"
                    ? "Purchased"
                    : "Access revoked"}
                </Text>
                <Text style={s.description}>
                  Purchased {new Date(selected.granted_at).toLocaleDateString()}
                </Text>
                <Text style={s.description}>{selected.access_message}</Text>
                <Text style={s.description}>
                  Save or open your edition using your device’s compatible
                  reader or audio app.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setSelected(null);
                    router.push("/account/support");
                  }}
                  style={s.filterOption}
                >
                  <HomeIcon name="help" size={21} />
                  <Text style={s.tabText}>Get help with this edition</Text>
                  <HomeIcon name="chevron" size={18} />
                </Pressable>
              </>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f3f8f6" },
  hero: {
    backgroundColor: "#005d52",
    paddingHorizontal: 22,
    paddingBottom: 12,
    overflow: "hidden",
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
  },
  title: {
    fontFamily: "PineDisplay",
    fontSize: 40,
    color: "#fffdef",
    marginBottom: 9,
  },
  subtitle: {
    fontFamily: "PineSans",
    fontSize: 17,
    lineHeight: 23,
    color: "#fffef5",
    marginBottom: 26,
    maxWidth: "70%",
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 30,
    paddingLeft: 15,
    minHeight: 52,
    marginHorizontal: -8,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 10,
    paddingVertical: 14,
    fontFamily: "PineSans",
    fontSize: 14,
    color: "#143c43",
  },
  filter: {
    borderLeftWidth: 1,
    borderColor: "#e9efec",
    width: 45,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
  },
  clear: { padding: 9 },
  tabs: {
    flexDirection: "row",
    paddingHorizontal: 14,
    paddingVertical: 15,
    gap: 6,
  },
  tab: {
    borderRadius: 16,
    backgroundColor: "#e4f1ed",
    paddingHorizontal: 3,
    flex: 1,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  activeTab: { backgroundColor: "#00887b" },
  tabText: { fontFamily: "PineSans", fontSize: 11, color: "#006e62" },
  cardActions: { flexDirection: "row", alignItems: "center", gap: 5 },
  back: { padding: 17, flexDirection: "row", alignItems: "center", gap: 8 },
  list: { paddingHorizontal: 14, gap: 13 },
  card: {
    flexDirection: "row",
    gap: 13,
    borderRadius: 19,
    backgroundColor: "#fbfdfb",
    padding: 9,
    boxShadow: "0 3px 16px #133c3910",
  },
  cover: { borderRadius: 7, overflow: "hidden", alignSelf: "flex-start" },
  cardBody: { flex: 1, paddingVertical: 4, gap: 8, minWidth: 0 },
  cardTop: { flexDirection: "row", gap: 3 },
  bookTitle: {
    fontFamily: "PineDisplay",
    fontSize: 19,
    lineHeight: 22,
    color: "#12333f",
  },
  author: {
    fontFamily: "PineSans",
    fontSize: 13,
    color: "#506d78",
    lineHeight: 19,
  },
  options: { width: 27, minHeight: 32, alignItems: "center" },
  dots: { fontSize: 25, color: "#143945", lineHeight: 25 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  pill: {
    flexDirection: "row",
    gap: 4,
    alignItems: "center",
    borderRadius: 9,
    backgroundColor: "#e1f0ed",
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  pillText: { fontFamily: "PineSans", color: "#00776a", fontSize: 11 },
  pdfPill: { backgroundColor: "#fbe8e5" },
  status: { fontFamily: "PineSans", fontSize: 11, color: "#6c8790" },
  open: { alignSelf: "flex-end", borderRadius: 22, overflow: "hidden" },
  openGradient: {
    minHeight: 38,
    flexDirection: "row",
    gap: 7,
    paddingHorizontal: 15,
    paddingVertical: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  openText: { color: "white", fontFamily: "PineSans", fontSize: 12 },
  help: { paddingVertical: 7 },
  empty: {
    alignItems: "center",
    paddingHorizontal: 22,
    paddingVertical: 40,
    gap: 14,
  },
  emptyIcon: { backgroundColor: "#e0f1eb", padding: 15, borderRadius: 40 },
  emptyTitle: {
    fontFamily: "PineDisplay",
    fontSize: 24,
    color: "#153b42",
    flexShrink: 1,
  },
  description: {
    fontFamily: "PineSans",
    color: "#68818b",
    lineHeight: 21,
    fontSize: 13,
  },
  primary: {
    backgroundColor: "#008476",
    paddingVertical: 13,
    paddingHorizontal: 24,
    borderRadius: 25,
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  white: { fontFamily: "PineSans", color: "white", fontSize: 14 },
  wish: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 14,
    borderRadius: 16,
    backgroundColor: "#fff",
  },
  load: { padding: 18, alignItems: "center" },
  nav: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    backgroundColor: "#f9fcfaf5",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 12,
    borderTopWidth: 1,
    borderColor: "#e0eae5",
  },
  navItem: { flex: 1, alignItems: "center", gap: 5, minHeight: 48 },
  navText: { fontFamily: "PineSans", fontSize: 11, color: "#5a7580" },
  overlay: {
    flex: 1,
    justifyContent: "center",
    backgroundColor: "#002c3088",
    padding: 22,
  },
  dialog: {
    backgroundColor: "#fafffb",
    padding: 23,
    borderRadius: 24,
    gap: 16,
  },
  dialogTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  filterOption: {
    paddingVertical: 15,
    borderTopWidth: 1,
    borderColor: "#dfebe5",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
});
