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
  useWindowDimensions,
  View,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import {
  router,
  Stack,
  useFocusEffect,
  useLocalSearchParams,
} from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import Animated, {
  FadeIn,
  FadeInDown,
  useReducedMotion,
} from "react-native-reanimated";
import {
  displayMoney,
  referenceCovers,
  type Book,
  type PublicHome,
} from "@books/api-client";
import { api, useAuth, usePreferences } from "@/services/api";
import { useSettingsPreferences } from "@/services/settings-preferences";
import headerArt from "../../../assets/home/reading-header.png";
import exploreArt from "../../../assets/home/explore-header.png";
import bannerArt from "../../../assets/home/reading-banner.png";
import genreArt from "../../../assets/home/genres.png";
import coverArt from "../../../assets/home/premium-bookstore-reference.png";
import { HomeIcon, type HomeIconName } from "./icon";
import { ShelfSlider } from "./shelf-slider";
import { ProductActions, ProductActionsProvider } from "./product-actions";

type Category = { id: number; name: string; slug: string };
type Banner = { key: string; title: string; body: string; href: string };
const editorial: Banner[] = [
  {
    key: "stories",
    title: "Stories worth\nstaying in for.",
    body: "Discover books from\nindependent voices.",
    href: "/books",
  },
  {
    key: "voices",
    title: "A new voice.\nA new favourite.",
    body: "Find a fresh perspective\nfor your next chapter.",
    href: "/books",
  },
  {
    key: "moments",
    title: "Make a little\ntime for stories.",
    body: "Your next great read\nis waiting to be discovered.",
    href: "/books",
  },
];
const categoryIcons: Record<string, HomeIconName> = {
  fiction: "book",
  romance: "heart",
  nonfiction: "leaf",
  poetry: "leaf",
  business: "business",
  children: "kids",
  kids: "kids",
  "self-help": "leaf",
};
function browse(q = "", category = "", all = false) {
  router.push({
    pathname: "/shop/[...path]",
    params: { path: ["search"], q, category, ...(all ? { all: "1" } : {}) },
  });
}
function campaignRoute(href: string) {
  // CMS links never launch arbitrary external origins inside the signed-in app.
  const path = href.split("?")[0];
  if (/^\/books\/[a-z0-9-]+$/.test(path))
    router.push({
      pathname: "/shop/[...path]",
      params: { path: ["books", path.slice(7)] },
    });
  else if (/^\/(pages|policies)\/[a-z0-9-]+$/.test(path))
    router.push({
      pathname: "/shop/[...path]",
      params: { path: ["pages", path.split("/")[2]] },
    });
  else browse();
}

function BookCard({
  book,
  width,
  discovery = false,
}: {
  book: Book;
  width: number;
  discovery?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const edition =
    book.editions.find((item) => item.amount !== null) ?? book.editions[0];
  const amount = edition?.pricing?.display_price ?? edition?.amount;
  const reviews = book.reviews ?? [];
  const reference = referenceCovers[book.slug];
  const rating = reviews.length
    ? reviews.reduce((sum, review) => sum + review.stars, 0) / reviews.length
    : null;
  return (
    <View style={{ width }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View ${book.title}`}
        onPress={() =>
          router.push({
            pathname: "/shop/[...path]",
            params: { path: ["books", book.slug] },
          })
        }
        style={({ pressed }) => [{ width, opacity: pressed ? 0.75 : 1 }]}
      >
        {book.cover_url && !failed ? (
          <Image
            source={{ uri: book.cover_url }}
            accessibilityLabel={book.cover_alt_text ?? `${book.title} cover`}
            contentFit="cover"
            transition={200}
            onError={() => setFailed(true)}
            style={[styles.cover, { height: width * 1.49 }]}
          />
        ) : reference ? (
          <View
            accessibilityRole="image"
            accessibilityLabel={book.title + " cover"}
            style={[styles.cover, { height: width * 1.49, overflow: "hidden" }]}
          >
            <Image
              source={coverArt}
              accessible={false}
              contentFit="fill"
              style={{
                position: "absolute",
                width: (1190 * width) / 120,
                height: (1322 * (width * 1.49)) / 168,
                left: (-reference[0] * width) / 120,
                top: (-reference[1] * (width * 1.49)) / 168,
              }}
            />
          </View>
        ) : (
          <LinearGradient
            colors={
              book.id % 2
                ? ["#c3d7ca", "#406e65", "#143c3a"]
                : ["#19565a", "#063d44", "#082a32"]
            }
            style={[styles.cover, styles.placeholder, { height: width * 1.49 }]}
          >
            <Text style={styles.coverImprint}>PINE BOOK PUBLISHING</Text>
            <HomeIcon name="leaf" color="#e8ce96" size={23} />
            <Text style={styles.coverTitle}>{book.title}</Text>
            <View style={styles.coverRule} />
            <Text style={styles.coverAuthor}>
              {book.authors.map((author) => author.name).join(", ")}
            </Text>
          </LinearGradient>
        )}
        <Text numberOfLines={1} style={styles.bookTitle}>
          {book.title}
        </Text>
        <Text numberOfLines={1} style={styles.author}>
          {book.authors.map((author) => author.name).join(", ") ||
            "Independent author"}
        </Text>
        {rating !== null ? (
          <Text
            accessibilityLabel={`${rating.toFixed(1)} out of 5 stars`}
            style={styles.rating}
          >
            {"★".repeat(Math.round(rating))}
            {"☆".repeat(5 - Math.round(rating))}{" "}
            <Text style={styles.ratingValue}>{rating.toFixed(1)}</Text>
          </Text>
        ) : (
          <Text style={styles.noReviews}>View reader reviews</Text>
        )}
        {!discovery ? (
          <Text style={styles.price}>
            {amount != null && edition
              ? displayMoney(amount, edition.currency)
              : "Price unavailable"}
          </Text>
        ) : null}
      </Pressable>
      {discovery ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
          }}
        >
          <Text
            accessibilityLabel={
              amount != null && edition
                ? displayMoney(amount, edition.currency)
                : "Price unavailable"
            }
            style={styles.price}
          >
            {amount != null && edition
              ? displayMoney(amount, edition.currency).replace(
                  /^(USD|CAD)\s*/,
                  "",
                )
              : "—"}
          </Text>
          <ProductActions book={book} inline />
        </View>
      ) : (
        <ProductActions book={book} />
      )}
    </View>
  );
}

export function HomeScreen({ explore = false }: { explore?: boolean }) {
  return (
    <ProductActionsProvider>
      <HomeContent explore={explore} />
    </ProductActionsProvider>
  );
}

function HomeContent({ explore = false }: { explore?: boolean }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const params = useLocalSearchParams<{
    q?: string;
    category?: string;
    format?: string;
    all?: string;
  }>();
  const [term, setTerm] = useState(params.q ?? "");
  const [search, setSearch] = useState(params.q ?? "");
  const [category, setCategory] = useState(params.category ?? "");
  const [format, setFormat] = useState(params.format ?? "");
  const [filters, setFilters] = useState(false);
  const [slide, setSlide] = useState(0);
  const [paused, setPaused] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const browsing =
    explore && (!!search || !!category || !!format || params.all === "1");
  useEffect(() => {
    if (!explore) return;
    setTerm(params.q ?? "");
    setSearch(params.q ?? "");
    setCategory(params.category ?? "");
    setFormat(params.format ?? "");
  }, [explore, params.q, params.category, params.format]);
  const token = useAuth((state) => state.token);
  const currency = usePreferences((state) => state.currency);
  const territory = usePreferences((state) => state.territory);
  const setCurrency = usePreferences((state) => state.setCurrency);
  const setTerritory = usePreferences((state) => state.setTerritory);
  const pageWidth = Math.min(width, 600);
  const cardWidth = Math.max(94, (pageWidth - 42) / 3.8);
  const catalogParams = new URLSearchParams({
    territory,
    currency,
    sort: "newest",
    limit: explore ? "24" : "48",
  });
  if (explore && search) catalogParams.set("q", search);
  if (explore && category) catalogParams.set("category", category);
  if (format) catalogParams.set("format", format);
  const catalog = useInfiniteQuery({
    queryKey: ["mobile-home-books", catalogParams.toString()],
    initialPageParam: 0,
    getNextPageParam: (page: {
      data: Book[];
      meta: { next_cursor: number | null };
    }) => page.meta.next_cursor ?? undefined,
    queryFn: ({ pageParam }) =>
      api<{ data: Book[]; meta: { next_cursor: number | null } }>(
        `books?${catalogParams}${pageParam ? `&cursor=${pageParam}` : ""}`,
      ),
    refetchInterval: 30000,
  });
  const categories = useQuery({
    queryKey: ["categories"],
    queryFn: () => api<{ data: Category[] }>("categories"),
    staleTime: 60000,
  });
  const home = useQuery({
    queryKey: ["public-home", territory, currency],
    queryFn: () =>
      api<{ data: PublicHome }>(
        `home?market=${territory}&currency=${currency}&channel=mobile`,
      ),
  });
  const kids = useQuery({
    queryKey: ["mobile-home-kids", territory, currency],
    queryFn: () =>
      api<{ data: Book[] }>(
        `books?category=children&limit=8&territory=${territory}&currency=${currency}`,
      ),
    enabled: !explore,
  });
  const curated = useQuery({
    queryKey: [
      "mobile-home-collections",
      home.data?.data.collections,
      territory,
      currency,
    ],
    queryFn: async () => {
      const results = await Promise.allSettled(
        ["bestsellers", "staff-picks", "trending"].map(async (slug) => {
          if (!home.data?.data.collections.some((item) => item.slug === slug))
            return [];
          return (
            await api<{ data: { books: Book[] } }>(
              `collections/${slug}?currency=${currency}&territory=${territory}`,
            )
          ).data.books;
        }),
      );
      return results.map((result) =>
        result.status === "fulfilled" ? result.value : [],
      );
    },
    enabled: home.isSuccess,
  });
  const me = useQuery({
    queryKey: ["mobile-home-me", token],
    queryFn: () => api<{ data: { user: { name: string } } }>("auth/me"),
    enabled: !!token,
  });
  const notifications = useQuery({
    queryKey: ["mobile-home-notifications", token],
    queryFn: () =>
      api<{ data: { data: { read_at: string | null }[] } }>("notifications"),
    enabled: !!token,
  });
  const banners: Banner[] = [
    ...(home.data?.data.campaigns ?? []).map((item) => ({
      key: `campaign-${item.id}`,
      title: item.headline,
      body: item.body,
      href: item.href,
    })),
    ...(home.data?.data.banners ?? []).map((item) => ({
      key: `banner-${item.id}`,
      title: item.title,
      body: "A little inspiration for your next chapter.",
      href: item.href,
    })),
  ];
  const slides = banners.length ? banners : editorial;
  const active = slide % slides.length;
  const selected = slides[active];
  useFocusEffect(
    useCallback(() => {
      if (paused || filters || explore) return;
      const timer = setInterval(() => setSlide((current) => current + 1), 6000);
      return () => clearInterval(timer);
    }, [paused, filters, explore]),
  );
  useEffect(() => {
    if (explore) {
      const timer = setTimeout(() => setSearch(term.trim()), 350);
      return () => clearTimeout(timer);
    }
  }, [term, explore]);
  const badges = useSettingsPreferences((state) => state.badges);
  const unread = badges
    ? (notifications.data?.data.data.filter((item) => !item.read_at).length ??
      0)
    : 0;
  const hour = new Date().getHours();
  const greeting =
    hour < 12
      ? "Good morning,"
      : hour < 18
        ? "Good afternoon,"
        : "Good evening,";
  const name = me.data?.data.user.name?.split(" ")[0] || "reader";
  const books = catalog.data?.pages.flatMap((page) => page.data) ?? [];
  const selection = (index: number, offset: number) =>
    curated.data?.[index]?.length
      ? curated.data[index]
      : [...books.slice(offset), ...books.slice(0, offset)];
  async function refresh() {
    setRefreshing(true);
    try {
      await Promise.all([
        catalog.refetch(),
        categories.refetch(),
        home.refetch(),
        ...(!explore ? [kids.refetch(), curated.refetch()] : []),
        ...(token ? [me.refetch(), notifications.refetch()] : []),
      ]);
    } finally {
      setRefreshing(false);
    }
  }
  return (
    <View style={styles.root}>
      <Stack.Screen
        options={{
          headerShown: false,
          animation: reduced ? "none" : "slide_from_right",
          title: explore ? "Explore books" : "Pine Book Publishing",
        }}
      />
      <StatusBar style="light" />
      <View style={[styles.frame, { maxWidth: 600 }]}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 95 + insets.bottom }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              tintColor="#008b7f"
            />
          }
        >
          <View
            style={[
              styles.header,
              { paddingTop: Math.max(insets.top, 18) + 12 },
            ]}
          >
            <Image
              source={explore ? exploreArt : headerArt}
              accessible={false}
              contentFit="cover"
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={["#00554d30", "#003e3788"]}
              style={StyleSheet.absoluteFill}
            />
            {!explore ? (
              <View style={styles.topRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Notifications"
                  onPress={() =>
                    router.push(token ? "/account/notifications" : "/login")
                  }
                  style={styles.headerIcon}
                >
                  <HomeIcon name="bell" color="#fff" size={25} />
                  {unread > 0 ? (
                    <View style={styles.notificationDot}>
                      <Text style={styles.notificationCount}>
                        {unread > 9 ? "9+" : unread}
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="My profile"
                  onPress={() => router.push(token ? "/account" : "/login")}
                  style={styles.avatar}
                >
                  <HomeIcon name="user" size={24} color="#446965" />
                </Pressable>
              </View>
            ) : null}
            <Text
              accessibilityRole="header"
              style={[
                styles.greeting,
                explore && { fontSize: 42, lineHeight: 51, marginTop: 12 },
              ]}
            >
              {explore ? "Explore" : greeting}
              {!explore ? "\n" : null}
              <Text style={styles.gold}>{explore ? "" : `${name}.`}</Text>
            </Text>
            <Text
              style={[
                styles.headerDescription,
                explore && { fontSize: 16, lineHeight: 22, marginBottom: 9 },
              ]}
            >
              {explore
                ? "Find Your Next\nGreat Read"
                : "Discover. Read. Support Authors. Belong."}
            </Text>
            <View style={styles.searchBar}>
              <HomeIcon name="search" size={23} color="#123f45" />
              <TextInput
                accessibilityLabel="Search books, authors, or topics"
                placeholder={
                  explore
                    ? "Search books, authors, ISBN, or topics…"
                    : "Search books, authors, or topics..."
                }
                placeholderTextColor="#7a8c91"
                value={term}
                onChangeText={setTerm}
                onSubmitEditing={() =>
                  explore ? setSearch(term.trim()) : browse(term.trim())
                }
                returnKeyType="search"
                style={styles.searchInput}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open book filters"
                onPress={() => setFilters(true)}
                style={styles.filterButton}
              >
                <HomeIcon name="filter" size={23} color="#123f45" />
              </Pressable>
            </View>
          </View>
          <Animated.View
            entering={reduced ? undefined : FadeInDown.duration(450)}
          >
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.categories}
            >
              {explore ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Browse All books"
                  accessibilityState={{ selected: !category }}
                  onPress={() => browse()}
                  style={[
                    styles.category,
                    styles.exploreCategory,
                    !category && styles.exploreCategoryActive,
                  ]}
                >
                  <View style={styles.categoryCircle}>
                    <HomeIcon name="book" size={25} />
                  </View>
                  <Text
                    style={[
                      styles.categoryLabel,
                      !category && { color: "#fff" },
                    ]}
                  >
                    All
                  </Text>
                </Pressable>
              ) : null}
              {(categories.data?.data ?? [])
                .slice(0, explore ? 4 : 5)
                .map((item, index) => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Browse ${item.name}`}
                    onPress={() => browse("", item.slug)}
                    style={[
                      styles.category,
                      explore && styles.exploreCategory,
                      explore &&
                        category === item.slug &&
                        styles.exploreCategoryActive,
                    ]}
                  >
                    <View
                      style={[
                        styles.categoryCircle,
                        (explore ? category === item.slug : index === 0) &&
                          styles.categoryActive,
                      ]}
                    >
                      <HomeIcon
                        name={categoryIcons[item.slug] ?? "book"}
                        color={
                          (explore ? category === item.slug : index === 0)
                            ? "#fff"
                            : "#00665f"
                        }
                        size={25}
                      />
                    </View>
                    <Text
                      style={[
                        styles.categoryLabel,
                        explore && category === item.slug && { color: "#fff" },
                      ]}
                    >
                      {item.name}
                    </Text>
                  </Pressable>
                ))}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Browse all categories"
                onPress={() => setFilters(true)}
                style={[styles.category, explore && styles.exploreCategory]}
              >
                <View style={styles.categoryCircle}>
                  <HomeIcon name="grid" size={24} filled />
                </View>
                <Text style={styles.categoryLabel}>More</Text>
              </Pressable>
            </ScrollView>
            {categories.isError ? (
              <Text accessibilityRole="alert" style={styles.inlineNotice}>
                Categories could not be loaded. Pull down to retry.
              </Text>
            ) : null}
            {!explore ? (
              <View style={styles.banner}>
                <Image
                  source={bannerArt}
                  contentFit="cover"
                  accessible={false}
                  style={StyleSheet.absoluteFill}
                />
                <LinearGradient
                  colors={["#001d21aa", "#001c1830"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={StyleSheet.absoluteFill}
                />
                <Animated.View
                  key={selected.key}
                  entering={reduced ? undefined : FadeIn.duration(550)}
                  style={styles.bannerContent}
                >
                  <Text style={styles.eyebrow}>
                    BOOKS MAKE A{"\n"}BRIGHTER TOMORROW
                  </Text>
                  <Text
                    accessibilityRole="header"
                    numberOfLines={3}
                    style={styles.bannerTitle}
                  >
                    {selected.title}
                  </Text>
                  <Text numberOfLines={3} style={styles.bannerBody}>
                    {selected.body}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Discover now"
                    onPress={() => campaignRoute(selected.href)}
                  >
                    <LinearGradient
                      colors={["#008a80", "#17b4a2"]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={styles.discover}
                    >
                      <Text style={styles.discoverLabel}>Discover Now</Text>
                      <HomeIcon name="arrow" color="#fff" size={20} />
                    </LinearGradient>
                  </Pressable>
                </Animated.View>
                <View style={styles.sliderControls}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      paused
                        ? "Play banner slideshow"
                        : "Pause banner slideshow"
                    }
                    onPress={() => setPaused(!paused)}
                    style={styles.pause}
                  >
                    <HomeIcon
                      name={paused ? "play" : "pause"}
                      color="#fff"
                      size={13}
                    />
                  </Pressable>
                  {slides.map((item, index) => (
                    <Pressable
                      key={item.key}
                      accessibilityRole="button"
                      accessibilityLabel={`Show banner ${index + 1}`}
                      accessibilityState={{ selected: active === index }}
                      onPress={() => setSlide(index)}
                      style={styles.dotTouch}
                    >
                      <View
                        style={[
                          styles.dot,
                          active === index && styles.activeDot,
                        ]}
                      />
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}
            {home.isError && !explore ? (
              <Text accessibilityRole="alert" style={styles.inlineNotice}>
                Featured content is unavailable. Showing bookstore inspiration.
              </Text>
            ) : null}
            {explore && !browsing ? (
              <>
                <View style={styles.sectionHeading}>
                  <Text accessibilityRole="header" style={styles.sectionTitle}>
                    Popular Genres
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="See all popular genres"
                    onPress={() => setFilters(true)}
                    style={styles.seeAll}
                  >
                    <Text style={styles.seeAllText}>See All</Text>
                    <HomeIcon name="chevron" size={16} />
                  </Pressable>
                </View>
                <ShelfSlider
                  label="popular genres"
                  step={84}
                  contentContainerStyle={styles.genres}
                >
                  {(categories.data?.data ?? []).map((item, index) => (
                    <Pressable
                      key={item.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Explore ${item.name}`}
                      onPress={() => browse("", item.slug)}
                      style={[
                        styles.genreCard,
                        {
                          width: 76,
                          height: 88,
                          alignItems: "center",
                          justifyContent: "flex-end",
                          paddingBottom: 8,
                          gap: 6,
                        },
                      ]}
                    >
                      <Image
                        source={genreArt}
                        accessible={false}
                        contentFit="fill"
                        style={{
                          position: "absolute",
                          left: -(index % 5) * 76,
                          top: 0,
                          width: 380,
                          height: 88,
                        }}
                      />
                      <LinearGradient
                        colors={["#002b2730", "#001d22c9"]}
                        style={StyleSheet.absoluteFill}
                      />
                      <View style={{ zIndex: 1 }}>
                        <HomeIcon
                          name={categoryIcons[item.slug] ?? "book"}
                          color="#fff"
                          size={25}
                        />
                      </View>
                      <Text
                        style={[
                          styles.genreTitle,
                          {
                            fontSize: 12,
                            lineHeight: 15,
                            padding: 0,
                            textAlign: "center",
                          },
                        ]}
                      >
                        {item.name}
                      </Text>
                    </Pressable>
                  ))}
                </ShelfSlider>
              </>
            ) : null}
            <View style={styles.sectionHeading}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>
                {explore
                  ? browsing
                    ? "The Bookshop"
                    : "Bestselling Books"
                  : "Trending Now"}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="See all books"
                onPress={() => browse("", "", true)}
                style={styles.seeAll}
              >
                <Text style={styles.seeAllText}>See All</Text>
                <HomeIcon name="chevron" size={16} />
              </Pressable>
            </View>
            {explore && (category || format || search) ? (
              <View style={styles.filterSummary}>
                <Text style={styles.author}>
                  {[
                    search && `“${search}”`,
                    categories.data?.data.find((item) => item.slug === category)
                      ?.name,
                    format,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear book filters"
                  onPress={() => {
                    setTerm("");
                    setSearch("");
                    setCategory("");
                    setFormat("");
                  }}
                >
                  <Text style={styles.seeAllText}>Clear all</Text>
                </Pressable>
              </View>
            ) : null}
            {!explore ? (
              <Text style={styles.selectionNote}>
                Fresh discoveries from our latest catalog.
              </Text>
            ) : null}
            {catalog.isPending ? (
              <View style={styles.empty}>
                <ActivityIndicator
                  color="#00857a"
                  accessibilityLabel="Loading books"
                />
              </View>
            ) : catalog.isError ? (
              <View style={styles.empty}>
                <HomeIcon name="book" size={34} />
                <Text accessibilityRole="alert" style={styles.emptyTitle}>
                  Your books couldn’t be loaded.
                </Text>
                <Text style={styles.author}>
                  Check your connection and try again.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Retry loading books"
                  onPress={() => void catalog.refetch()}
                  style={styles.retry}
                >
                  <Text style={styles.seeAllText}>Try again</Text>
                </Pressable>
              </View>
            ) : !books.length ? (
              <View style={styles.empty}>
                <HomeIcon name="book" size={38} />
                <Text style={styles.emptyTitle}>
                  A new chapter is on its way.
                </Text>
                <Text style={styles.author}>
                  Try another search or browse all books.
                </Text>
              </View>
            ) : browsing ? (
              <View style={styles.bookGrid}>
                {books.map((book) => (
                  <BookCard
                    key={book.id}
                    book={book}
                    width={(pageWidth - 52) / 2}
                  />
                ))}
              </View>
            ) : explore ? (
              <ShelfSlider
                label="bestselling books"
                step={cardWidth + 9}
                contentContainerStyle={styles.books}
              >
                {selection(0, 1).map((book) => (
                  <BookCard
                    key={book.id}
                    book={book}
                    width={cardWidth}
                    discovery
                  />
                ))}
              </ShelfSlider>
            ) : (
              <ShelfSlider
                label="trending books"
                step={cardWidth + 9}
                contentContainerStyle={styles.books}
              >
                {books.map((book) => (
                  <BookCard key={book.id} book={book} width={cardWidth} />
                ))}
              </ShelfSlider>
            )}
            {browsing && catalog.hasNextPage ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Load more books"
                disabled={catalog.isFetchingNextPage}
                onPress={() => void catalog.fetchNextPage()}
                style={styles.retry}
              >
                <Text style={styles.seeAllText}>
                  {catalog.isFetchingNextPage ? "Loading…" : "Load more books"}
                </Text>
              </Pressable>
            ) : null}
            {explore && !browsing && books.length ? (
              <>
                <View style={styles.sectionHeading}>
                  <Text accessibilityRole="header" style={styles.sectionTitle}>
                    Recommended for You
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="See all recommended books"
                    onPress={() => browse("", "", true)}
                    style={styles.seeAll}
                  >
                    <Text style={styles.seeAllText}>See All</Text>
                    <HomeIcon name="chevron" size={16} />
                  </Pressable>
                </View>
                <ShelfSlider
                  label="recommended discovery books"
                  step={cardWidth + 9}
                  contentContainerStyle={styles.books}
                >
                  {selection(1, 2).map((book) => (
                    <BookCard
                      key={book.id}
                      book={book}
                      width={cardWidth}
                      discovery
                    />
                  ))}
                </ShelfSlider>
              </>
            ) : null}
            {!explore ? (
              <>
                {[
                  { title: "New This Week", books, category: "" },
                  {
                    title: "Bestsellers",
                    books: selection(0, 1),
                    category: "",
                  },
                  {
                    title: "Staff Picks",
                    books: selection(1, 2),
                    category: "",
                  },
                  {
                    title: "Kids’ Books",
                    books: kids.data?.data ?? [],
                    category: "children",
                  },
                ].map((shelf) => (
                  <View key={shelf.title}>
                    <View style={styles.sectionHeading}>
                      <Text
                        accessibilityRole="header"
                        style={styles.sectionTitle}
                      >
                        {shelf.title}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`See all ${shelf.title}`}
                        onPress={() => browse("", shelf.category)}
                        style={styles.seeAll}
                      >
                        <Text style={styles.seeAllText}>See All</Text>
                        <HomeIcon name="chevron" size={16} />
                      </Pressable>
                    </View>
                    {shelf.title === "Kids’ Books" && kids.isPending ? (
                      <ActivityIndicator
                        color="#00857a"
                        accessibilityLabel="Loading kids books"
                      />
                    ) : shelf.title === "Kids’ Books" && kids.isError ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Retry kids books"
                        onPress={() => void kids.refetch()}
                        style={styles.empty}
                      >
                        <Text style={styles.author}>
                          Kids’ books couldn’t be loaded. Tap to retry.
                        </Text>
                      </Pressable>
                    ) : shelf.books.length ? (
                      <ShelfSlider
                        label={shelf.title}
                        step={cardWidth + 9}
                        contentContainerStyle={styles.books}
                      >
                        {shelf.books.map((book) => (
                          <BookCard
                            key={book.id}
                            book={book}
                            width={cardWidth}
                          />
                        ))}
                      </ShelfSlider>
                    ) : (
                      <Text style={styles.selectionNote}>
                        No books available in this selection yet.
                      </Text>
                    )}
                  </View>
                ))}
                <View style={styles.sectionHeading}>
                  <Text accessibilityRole="header" style={styles.sectionTitle}>
                    Browse by Genre
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="See all genres"
                    onPress={() => setFilters(true)}
                    style={styles.seeAll}
                  >
                    <Text style={styles.seeAllText}>See All</Text>
                  </Pressable>
                </View>
                <ShelfSlider
                  label="genres"
                  step={122}
                  contentContainerStyle={styles.genres}
                >
                  {(categories.data?.data ?? []).map((item, index) => (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Explore ${item.name}`}
                      onPress={() => browse("", item.slug)}
                      key={item.id}
                      style={styles.genreCard}
                    >
                      <Image
                        source={genreArt}
                        accessible={false}
                        contentFit="fill"
                        style={{
                          position: "absolute",
                          left: -(index % 5) * 114,
                          top: 0,
                          width: 570,
                          height: 130,
                        }}
                      />
                      <LinearGradient
                        colors={["transparent", "#001e22c9"]}
                        style={StyleSheet.absoluteFill}
                      />
                      <Text style={styles.genreTitle}>{item.name}</Text>
                    </Pressable>
                  ))}
                </ShelfSlider>
              </>
            ) : null}
          </Animated.View>
        </ScrollView>
        <View
          accessibilityRole="tablist"
          accessibilityLabel="Main navigation"
          style={[styles.nav, { paddingBottom: Math.max(insets.bottom, 10) }]}
        >
          {(
            [
              { label: "Home", icon: "home", href: "/shop", active: !explore },
              {
                label: "Explore",
                icon: "search",
                href: "/shop/search",
                active: explore,
              },
              { label: "Bag", icon: "bag", href: "/shop/cart", active: false },
              {
                label: "Library",
                icon: "book",
                href: "/shop/library",
                active: false,
              },
              {
                label: "Profile",
                icon: "user",
                href: token ? "/account" : "/login",
                active: false,
              },
            ] as const
          ).map((item) => (
            <Pressable
              key={item.label}
              accessibilityRole="tab"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: item.active }}
              aria-selected={item.active}
              onPress={() => {
                if (!item.active) router.push(item.href);
              }}
              style={({ pressed }) => [
                styles.navItem,
                pressed && { opacity: 0.6, transform: [{ scale: 0.96 }] },
              ]}
            >
              <HomeIcon
                name={item.icon}
                color={item.active ? "#008377" : "#6d878d"}
                filled={item.active && item.icon === "home"}
                size={26}
              />
              <Text style={[styles.navLabel, item.active && styles.navActive]}>
                {item.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      <Modal
        visible={filters}
        transparent
        animationType={reduced ? "none" : "slide"}
        onRequestClose={() => setFilters(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss book filters"
            onPress={() => setFilters(false)}
            style={StyleSheet.absoluteFill}
          />
          <View
            style={[
              styles.filterSheet,
              { paddingBottom: Math.max(insets.bottom, 20) },
            ]}
          >
            <View style={styles.sheetHeading}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>
                Find your perfect read
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close book filters"
                onPress={() => setFilters(false)}
                style={styles.headerIcon}
              >
                <HomeIcon name="close" />
              </Pressable>
            </View>
            <ScrollView>
              <Text style={styles.filterLabel}>Subjects</Text>
              <View style={styles.chips}>
                {[
                  { id: 0, name: "All books", slug: "" },
                  ...(categories.data?.data ?? []),
                ].map((item) => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: category === item.slug }}
                    onPress={() => setCategory(item.slug)}
                    style={[
                      styles.chip,
                      category === item.slug && styles.chipSelected,
                    ]}
                  >
                    <Text
                      style={
                        category === item.slug
                          ? styles.chipTextSelected
                          : styles.chipText
                      }
                    >
                      {item.name}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.filterLabel}>Book format</Text>
              <View style={styles.chips}>
                {["", "paperback", "hardcover", "epub", "pdf", "audiobook"].map(
                  (item) => (
                    <Pressable
                      key={item}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: format === item }}
                      onPress={() => setFormat(item)}
                      style={[
                        styles.chip,
                        format === item && styles.chipSelected,
                      ]}
                    >
                      <Text
                        style={
                          format === item
                            ? styles.chipTextSelected
                            : styles.chipText
                        }
                      >
                        {item ? item.toUpperCase() : "All formats"}
                      </Text>
                    </Pressable>
                  ),
                )}
              </View>
              <Text style={styles.filterLabel}>Shop currency & region</Text>
              <View style={styles.chips}>
                {(["USD", "CAD"] as const).map((item) => (
                  <Pressable
                    key={item}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: currency === item }}
                    onPress={() => setCurrency(item)}
                    style={[
                      styles.chip,
                      currency === item && styles.chipSelected,
                    ]}
                  >
                    <Text
                      style={
                        currency === item
                          ? styles.chipTextSelected
                          : styles.chipText
                      }
                    >
                      {item}
                    </Text>
                  </Pressable>
                ))}
                {(["US", "CA"] as const).map((item) => (
                  <Pressable
                    key={item}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: territory === item }}
                    onPress={() => setTerritory(item)}
                    style={[
                      styles.chip,
                      territory === item && styles.chipSelected,
                    ]}
                  >
                    <Text
                      style={
                        territory === item
                          ? styles.chipTextSelected
                          : styles.chipText
                      }
                    >
                      {item}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Show matching books"
              style={styles.showBooks}
              onPress={() => {
                setFilters(false);
                if (!explore)
                  router.push({
                    pathname: "/shop/[...path]",
                    params: { path: ["search"], q: term, category, format },
                  });
              }}
            >
              <Text style={styles.discoverLabel}>Show matching books</Text>
              <HomeIcon name="arrow" color="#fff" />
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  exploreCategory: {
    minWidth: 55,
    paddingHorizontal: 6,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e3edeb",
    backgroundColor: "#f8fbf9",
    boxShadow: "0px 2px 6px #153d4209",
  },
  exploreCategoryActive: { backgroundColor: "#008578", borderColor: "#008578" },
  root: { flex: 1, backgroundColor: "#f4f8f6" },
  frame: { flex: 1, width: "100%", alignSelf: "center" },
  header: {
    paddingHorizontal: 21,
    paddingBottom: 10,
    borderBottomLeftRadius: 23,
    borderBottomRightRadius: 23,
    overflow: "hidden",
    backgroundColor: "#006b61",
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 12,
    marginBottom: 14,
  },
  headerIcon: {
    minHeight: 44,
    minWidth: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  avatar: {
    height: 35,
    width: 35,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: "#fff",
    backgroundColor: "#deebe6",
    alignItems: "center",
    justifyContent: "center",
  },
  notificationDot: {
    position: "absolute",
    top: 3,
    right: 0,
    minWidth: 13,
    height: 13,
    borderRadius: 8,
    backgroundColor: "#f84b40",
    alignItems: "center",
    justifyContent: "center",
  },
  notificationCount: { color: "white", fontFamily: "PineSans", fontSize: 8 },
  greeting: {
    fontFamily: "PineDisplay",
    fontSize: 32,
    lineHeight: 33,
    color: "#fffaf0",
  },
  gold: { color: "#f2dbab" },
  headerDescription: {
    fontFamily: "PineSans",
    fontSize: 12,
    lineHeight: 18,
    color: "#f5f7ee",
    marginTop: 8,
    marginBottom: 13,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 30,
    paddingLeft: 14,
    minHeight: 44,
    gap: 9,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontFamily: "PineSans",
    fontSize: 12,
    color: "#153b43",
    paddingVertical: 13,
  },
  filterButton: {
    width: 45,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderLeftWidth: 1,
    borderColor: "#eef3f2",
  },
  categories: {
    flexGrow: 1,
    justifyContent: "space-between",
    paddingHorizontal: 19,
    paddingVertical: 13,
    gap: 6,
  },
  category: { alignItems: "center", gap: 5, minWidth: 43 },
  categoryCircle: {
    width: 38,
    height: 38,
    borderRadius: 23,
    backgroundColor: "#dfedeb",
    alignItems: "center",
    justifyContent: "center",
  },
  categoryActive: { backgroundColor: "#008b7e" },
  categoryLabel: { fontFamily: "PineSans", fontSize: 10, color: "#163d44" },
  banner: {
    marginHorizontal: 16,
    minHeight: 193,
    borderRadius: 15,
    overflow: "hidden",
    backgroundColor: "#07392f",
  },
  bannerContent: {
    padding: 19,
    paddingBottom: 22,
    alignItems: "flex-start",
    width: "79%",
  },
  eyebrow: {
    fontFamily: "PineSans",
    color: "#fff1d0",
    fontSize: 7.5,
    lineHeight: 12,
    letterSpacing: 2.2,
    marginBottom: 5,
  },
  bannerTitle: {
    fontFamily: "PineDisplay",
    color: "#fffdf3",
    fontSize: 29,
    lineHeight: 30,
  },
  bannerBody: {
    color: "#fffdf5",
    fontFamily: "PineSans",
    fontSize: 11,
    lineHeight: 15,
    marginTop: 8,
    marginBottom: 11,
  },
  discover: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 25,
    minHeight: 37,
    paddingHorizontal: 18,
  },
  discoverLabel: {
    fontFamily: "PineSans",
    fontSize: 13,
    fontWeight: "600",
    color: "#fff",
  },
  sliderControls: {
    position: "absolute",
    right: 11,
    bottom: 5,
    flexDirection: "row",
    alignItems: "center",
  },
  pause: {
    height: 30,
    width: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  dotTouch: {
    width: 19,
    height: 30,
    justifyContent: "center",
    alignItems: "center",
  },
  dot: { width: 6, height: 6, borderRadius: 4, backgroundColor: "#ffffff55" },
  activeDot: { width: 13, backgroundColor: "#fff" },
  sectionHeading: {
    paddingHorizontal: 18,
    marginTop: 15,
    marginBottom: 9,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sectionTitle: {
    fontFamily: "PineDisplay",
    fontSize: 21,
    color: "#123942",
    lineHeight: 29,
  },
  seeAll: { minHeight: 34, flexDirection: "row", gap: 2, alignItems: "center" },
  seeAllText: {
    fontFamily: "PineSans",
    fontSize: 11,
    color: "#007c71",
    fontWeight: "600",
  },
  selectionNote: {
    fontFamily: "PineSans",
    fontSize: 9,
    color: "#70858a",
    marginHorizontal: 18,
    marginTop: -5,
    marginBottom: 9,
  },
  books: { paddingHorizontal: 18, gap: 9, paddingBottom: 3 },
  cover: { width: "100%", borderRadius: 8, backgroundColor: "#dfece6" },
  placeholder: {
    padding: 8,
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: "#d5bb79",
  },
  coverImprint: {
    fontFamily: "PineSans",
    color: "#e6d49a",
    fontSize: 4,
    letterSpacing: 0.8,
    textAlign: "center",
    marginTop: 4,
  },
  coverTitle: {
    fontFamily: "PineDisplay",
    fontSize: 17,
    color: "#fff0c6",
    textAlign: "center",
    lineHeight: 21,
  },
  coverRule: { width: "40%", height: 1, backgroundColor: "#d4c398" },
  coverAuthor: {
    fontFamily: "PineSans",
    color: "#f3e8c9",
    fontSize: 7,
    textAlign: "center",
    marginBottom: 5,
  },
  bookTitle: {
    fontFamily: "PineSans",
    color: "#133b44",
    fontWeight: "600",
    fontSize: 11,
    marginTop: 7,
  },
  author: {
    fontFamily: "PineSans",
    color: "#6b838b",
    fontSize: 10,
    lineHeight: 16,
  },
  rating: { fontSize: 10, color: "#ff7d32", marginTop: 2 },
  ratingValue: { color: "#24434a", fontFamily: "PineSans" },
  noReviews: {
    color: "#8a9a9b",
    fontFamily: "PineSans",
    fontSize: 8,
    marginVertical: 2,
  },
  price: {
    fontFamily: "PineSans",
    fontWeight: "700",
    fontSize: 12,
    color: "#133b44",
  },
  genres: { paddingHorizontal: 18, gap: 8, paddingBottom: 8 },
  genreCard: {
    height: 101,
    width: 114,
    borderRadius: 9,
    overflow: "hidden",
    justifyContent: "flex-end",
    backgroundColor: "#174541",
  },
  genreTitle: {
    fontFamily: "PineDisplay",
    color: "#fffbea",
    fontSize: 17,
    lineHeight: 20,
    padding: 10,
  },
  nav: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "#f9fcfb",
    borderTopLeftRadius: 19,
    borderTopRightRadius: 19,
    flexDirection: "row",
    paddingTop: 9,
    borderTopWidth: 1,
    borderColor: "#e0eae7",
    boxShadow: "0 -3px 14px #103d3910",
  },
  navItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    minHeight: 44,
  },
  navLabel: { fontFamily: "PineSans", fontSize: 10, color: "#536e77" },
  navActive: { color: "#008377", fontWeight: "600" },
  empty: {
    alignItems: "center",
    justifyContent: "center",
    padding: 25,
    minHeight: 170,
    gap: 9,
  },
  emptyTitle: {
    fontFamily: "PineDisplay",
    color: "#17443f",
    fontSize: 20,
    textAlign: "center",
  },
  retry: { padding: 12 },
  inlineNotice: {
    fontFamily: "PineSans",
    fontSize: 11,
    color: "#7e5e2b",
    paddingHorizontal: 20,
    paddingVertical: 7,
  },
  bookGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: 18,
    gap: 16,
  },
  filterSummary: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingBottom: 12,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "#002e3580",
    justifyContent: "flex-end",
  },
  filterSheet: {
    maxHeight: "85%",
    backgroundColor: "#f8fbf8",
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    padding: 22,
    gap: 12,
  },
  sheetHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  filterLabel: {
    fontFamily: "PineSans",
    fontWeight: "600",
    color: "#163e43",
    fontSize: 14,
    marginVertical: 12,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minHeight: 42,
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#cfdfd8",
    backgroundColor: "#fff",
  },
  chipSelected: { backgroundColor: "#00796e", borderColor: "#00796e" },
  chipText: { fontFamily: "PineSans", color: "#315e59", fontSize: 12 },
  chipTextSelected: { fontFamily: "PineSans", color: "#fff", fontSize: 12 },
  showBooks: {
    backgroundColor: "#008578",
    minHeight: 47,
    borderRadius: 24,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
    marginTop: 10,
  },
});
