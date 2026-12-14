import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Stack, router, useFocusEffect, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import Animated, {
  FadeInDown,
  useReducedMotion,
} from "react-native-reanimated";
import { api, useAuth } from "@/services/api";
import { useSettingsPreferences } from "@/services/settings-preferences";
import { HomeIcon, type HomeIconName } from "@/features/home/icon";
import banner from "../../../assets/home/reading-header.png";

type Category = "All" | "Orders" | "Books" | "Updates" | "Promotions";
type Notice = {
  id: string;
  read_at: string | null;
  created_at: string;
  data: unknown;
};
type Page = {
  data: { data: Notice[]; current_page: number; last_page: number };
};
const tabs: Category[] = ["All", "Orders", "Books", "Updates", "Promotions"];
function content(item: Notice): {
  title: string;
  message: string;
  path: string;
} {
  let value = item.data;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      value = {};
    }
  }
  const data =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  return {
    title: typeof data.title === "string" ? data.title : "Account update",
    message: typeof data.message === "string" ? data.message : "",
    path: typeof data.path === "string" ? data.path : "",
  };
}
function category(item: Notice): Category {
  const data = content(item);
  const text = `${data.title} ${data.path}`.toLowerCase();
  if (/offer|discount|promotion|price drop|coupon/.test(text))
    return "Promotions";
  if (/order|deliver|ship|payment|refund/.test(text)) return "Orders";
  if (/book|review|library|author|reading/.test(text)) return "Books";
  return "Updates";
}
function presentation(item: Notice): {
  icon: HomeIconName;
  color: string;
  background: string;
} {
  const title = content(item).title.toLowerCase();
  if (/review/.test(title))
    return { icon: "heart", color: "#b43140", background: "#ffe1e3" };
  if (/offer|promotion|discount/.test(title))
    return { icon: "mail", color: "#176382", background: "#deedff" };
  if (/price/.test(title))
    return { icon: "bell", color: "#655092", background: "#eee6fb" };
  if (/welcome/.test(title))
    return { icon: "box", color: "#a13d44", background: "#ffe4e2" };
  if (category(item) === "Orders")
    return {
      icon: /deliver/.test(title) ? "truck" : "bag",
      color: "#007c70",
      background: "#e0f1eb",
    };
  return {
    icon: category(item) === "Books" ? "book" : "bell",
    color: "#00776a",
    background: "#e0f1ed",
  };
}
function group(item: Notice) {
  const date = new Date(item.created_at);
  if (!Number.isFinite(date.getTime())) return "Earlier";
  const now = new Date();
  const today = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  const day = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ).getTime();
  const days = Math.round((today - day) / 86400000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days >= 2 && days < 7) return "This Week";
  return "Earlier";
}
function time(item: Notice) {
  const date = new Date(item.created_at);
  if (!Number.isFinite(date.getTime())) return "";
  return group(item) === "Today"
    ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : group(item) === "Yesterday"
      ? "Yesterday"
      : date.toLocaleDateString([], { day: "numeric", month: "short" });
}
// Notification paths are server data. Only navigate to supported local customer routes.
function destination(path: string): Href | null {
  if (
    /^\/account(?:\/(?:orders|library|wishlist|notifications|profile|settings)(?:\/[a-zA-Z0-9_-]+)?)?\/?$/.test(
      path,
    )
  )
    return path as Href;
  if (/^\/books\/[a-zA-Z0-9_-]+\/?$/.test(path)) return `/shop${path}` as Href;
  return null;
}

export function NotificationsScreen() {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const token = useAuth((state) => state.token);
  const ready = useAuth((state) => state.ready);
  const client = useQueryClient();
  const [tab, setTab] = useState<Category>("All");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const locked = useRef(false);
  const query = useInfiniteQuery({
    queryKey: ["mobile-notifications", token],
    enabled: !!token,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => api<Page>(`notifications?page=${pageParam}`),
    getNextPageParam: (page) =>
      page.data.current_page < page.data.last_page
        ? page.data.current_page + 1
        : undefined,
  });
  useEffect(() => {
    if (ready && !token) router.replace("/login");
  }, [ready, token]);
  useFocusEffect(
    useCallback(() => {
      if (token) void query.refetch();
    }, [token, query.refetch]),
  );
  const items = query.data?.pages.flatMap((page) => page.data.data) ?? [];
  const visible = items.filter(
    (item) => tab === "All" || category(item) === tab,
  );
  const badges = useSettingsPreferences((state) => state.badges);
  const unread = badges ? items.filter((item) => !item.read_at).length : 0;
  async function mark(item?: Notice) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      let all = item ? [item] : [...items];
      if (!item) {
        const last = query.data?.pages.at(-1)?.data;
        for (
          let page = (last?.current_page ?? 0) + 1;
          page <= (last?.last_page ?? 0);
          page++
        ) {
          const response = await api<Page>(`notifications?page=${page}`);
          all = all.concat(response.data.data);
        }
      }
      for (const notice of all.filter((value) => !value.read_at)) {
        await api(`notifications/${encodeURIComponent(notice.id)}/read`, {
          method: "POST",
        });
      }
      if (item) {
        const href = destination(content(item).path);
        if (href) router.push(href);
      }
    } catch {
      setError("Unable to update notifications. Please try again.");
    } finally {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["mobile-notifications"] }),
        client.invalidateQueries({ queryKey: ["mobile-home-notifications"] }),
        client.invalidateQueries({
          queryKey: ["mobile-profile-notifications"],
        }),
      ]);
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <View style={s.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 100 + insets.bottom }}
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching}
            onRefresh={() => void query.refetch()}
            tintColor="#008b7d"
          />
        }
      >
        <View style={[s.hero, { paddingTop: insets.top + 10 }]}>
          <Image
            source={banner}
            contentFit="cover"
            contentPosition="right center"
            style={StyleSheet.absoluteFill}
            accessible={false}
          />
          <LinearGradient
            colors={["#003e39b8", "#003e3900"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace("/account")
            }
            style={s.back}
          >
            <HomeIcon name="back" color="#fffef2" size={25} />
          </Pressable>
          <Text accessibilityRole="header" style={s.title}>
            Notifications
          </Text>
          <Text style={s.subtitle}>
            Stay updated with your books,{"\n"}orders and more.
          </Text>
        </View>
        <View style={s.sheet}>
          <View
            style={s.tabs}
            accessibilityRole="tablist"
            accessibilityLabel="Notification categories"
          >
            {tabs.map((value) => (
              <Pressable
                key={value}
                accessibilityRole="tab"
                accessibilityState={{ selected: value === tab }}
                onPress={() => setTab(value)}
                style={[s.tab, value === tab && s.activeTab]}
              >
                <Text style={[s.tabText, value === tab && s.activeText]}>
                  {value}
                </Text>
              </Pressable>
            ))}
          </View>
          {error ? (
            <Text accessibilityRole="alert" style={s.error}>
              {error}
            </Text>
          ) : null}
          <View style={s.list}>
            <View style={s.toolbar}>
              <Text style={s.heading}>
                {visible.some((item) => group(item) === "Today")
                  ? "Today"
                  : "Your updates"}
              </Text>
              <Pressable
                accessibilityRole="button"
                disabled={busy || query.isPending || !items.length}
                onPress={() => void mark()}
                style={{ paddingVertical: 12, opacity: busy ? 0.5 : 1 }}
              >
                <Text style={s.mark}>
                  {busy ? "Updating…" : "Mark all as read"}
                </Text>
              </Pressable>
            </View>
            {query.isPending ? (
              <ActivityIndicator color="#008478" style={{ padding: 40 }} />
            ) : query.isError ? (
              <View style={s.empty}>
                <HomeIcon name="bell" size={34} />
                <Text style={s.heading}>Couldn’t load notifications</Text>
                <Text style={s.message}>
                  Check your connection and try again.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void query.refetch()}
                  style={s.retry}
                >
                  <Text style={s.activeText}>Try again</Text>
                </Pressable>
              </View>
            ) : !visible.length ? (
              <View style={s.empty}>
                <View style={s.emptyIcon}>
                  <HomeIcon name="bell" size={34} />
                </View>
                <Text style={s.heading}>
                  {tab === "All"
                    ? "You’re all caught up"
                    : `No ${tab.toLowerCase()} yet`}
                </Text>
                <Text style={s.message}>
                  Your book, order and account updates will appear here.
                </Text>
              </View>
            ) : null}
            {["Today", "Yesterday", "This Week", "Earlier"].map((label) => {
              const rows = visible.filter((item) => group(item) === label);
              if (!rows.length) return null;
              return (
                <View key={label} style={s.group}>
                  {label !== "Today" ? (
                    <Text accessibilityRole="header" style={s.heading}>
                      {label}
                    </Text>
                  ) : null}
                  {rows.map((item, index) => {
                    const data = content(item);
                    const look = presentation(item);
                    return (
                      <Animated.View
                        key={item.id}
                        entering={
                          reduced
                            ? undefined
                            : FadeInDown.delay(
                                Math.min(index, 5) * 35,
                              ).duration(260)
                        }
                      >
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`${data.title}${item.read_at ? "" : ", unread"}`}
                          disabled={busy}
                          onPress={() => void mark(item)}
                          style={({ pressed }) => [
                            s.row,
                            !item.read_at && s.unreadRow,
                            pressed && { opacity: 0.7 },
                          ]}
                        >
                          <View
                            style={[
                              s.circle,
                              { backgroundColor: look.background },
                            ]}
                          >
                            <HomeIcon
                              name={look.icon}
                              color={look.color}
                              size={27}
                            />
                          </View>
                          <View style={s.copy}>
                            <Text style={s.noticeTitle}>{data.title}</Text>
                            <Text style={s.message}>{data.message}</Text>
                          </View>
                          <View style={s.meta}>
                            <Text style={s.time}>{time(item)}</Text>
                            {!item.read_at ? (
                              <View accessibilityLabel="Unread" style={s.dot} />
                            ) : null}
                          </View>
                        </Pressable>
                      </Animated.View>
                    );
                  })}
                </View>
              );
            })}
            {query.hasNextPage ? (
              <Pressable
                accessibilityRole="button"
                disabled={query.isFetchingNextPage}
                onPress={() => void query.fetchNextPage()}
                style={s.load}
              >
                <Text style={s.mark}>
                  {query.isFetchingNextPage
                    ? "Loading…"
                    : "Load more notifications"}
                </Text>
              </Pressable>
            ) : null}
          </View>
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
              label: "Notifications",
              icon: "bell",
              href: "/account/notifications",
            },
          ] as const
        ).map((item) => (
          <Pressable
            key={item.label}
            accessibilityRole="tab"
            accessibilityState={{ selected: item.icon === "bell" }}
            onPress={() => {
              if (item.icon !== "bell") router.push(item.href);
            }}
            style={s.navItem}
          >
            <View>
              <HomeIcon
                name={item.icon}
                size={25}
                color={item.icon === "bell" ? "#008679" : "#647f89"}
                filled={item.icon === "bell"}
              />
              {item.icon === "bell" && unread > 0 ? (
                <View style={s.badge}>
                  <Text style={s.badgeText}>
                    {unread > 99 ? "99+" : unread}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text
              style={[s.navText, item.icon === "bell" && { color: "#00776b" }]}
            >
              {item.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f4f9f7" },
  hero: {
    minHeight: 235,
    paddingHorizontal: 24,
    paddingBottom: 44,
    backgroundColor: "#005e54",
    overflow: "hidden",
  },
  back: {
    width: 44,
    height: 44,
    justifyContent: "center",
    marginLeft: -12,
    marginBottom: 7,
  },
  title: {
    fontFamily: "PineDisplay",
    fontSize: 35,
    color: "#fffdf1",
    marginBottom: 8,
  },
  subtitle: {
    fontFamily: "PineSans",
    color: "#fffef5",
    fontSize: 15,
    lineHeight: 21,
    maxWidth: "75%",
  },
  sheet: {
    backgroundColor: "#f4f9f7",
    borderTopLeftRadius: 25,
    borderTopRightRadius: 25,
    marginTop: -23,
    paddingTop: 14,
  },
  tabs: {
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 14,
    paddingBottom: 10,
  },
  tab: {
    backgroundColor: "#e5f2ef",
    borderRadius: 15,
    paddingHorizontal: 4,
    paddingVertical: 12,
    flex: 1,
    alignItems: "center",
  },
  activeTab: { backgroundColor: "#008779" },
  tabText: { fontFamily: "PineSans", color: "#006d61", fontSize: 12 },
  activeText: { color: "#fff", fontFamily: "PineSans" },
  list: { paddingHorizontal: 14 },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  heading: {
    fontFamily: "PineSans",
    fontWeight: "600",
    fontSize: 17,
    color: "#133642",
  },
  mark: { fontFamily: "PineSans", color: "#007a6c", fontSize: 13 },
  group: { gap: 8, marginTop: 12, marginBottom: 5 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 15,
    paddingVertical: 13,
    paddingHorizontal: 8,
    backgroundColor: "#f9fcfa",
    minHeight: 86,
  },
  unreadRow: { backgroundColor: "#eaf5f1" },
  circle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  copy: { flex: 1, gap: 4 },
  noticeTitle: {
    fontFamily: "PineSans",
    fontSize: 15,
    fontWeight: "600",
    color: "#123440",
  },
  message: {
    fontFamily: "PineSans",
    color: "#59747f",
    fontSize: 13,
    lineHeight: 19,
  },
  meta: {
    alignSelf: "stretch",
    alignItems: "flex-end",
    justifyContent: "space-between",
    paddingVertical: 2,
    maxWidth: 68,
  },
  time: { fontFamily: "PineSans", fontSize: 11, color: "#6b9299" },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: "#009b82",
    marginRight: 2,
  },
  empty: {
    paddingVertical: 45,
    paddingHorizontal: 20,
    alignItems: "center",
    gap: 12,
  },
  emptyIcon: { padding: 20, backgroundColor: "#e0f1eb", borderRadius: 40 },
  retry: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 20,
    backgroundColor: "#007b6e",
  },
  error: { color: "#a43434", padding: 14, fontFamily: "PineSans" },
  load: { padding: 18, alignItems: "center" },
  nav: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "#f9fcfaf5",
    borderTopWidth: 1,
    borderColor: "#e0ece7",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    flexDirection: "row",
    paddingTop: 12,
  },
  navItem: { flex: 1, alignItems: "center", gap: 5, minHeight: 48 },
  navText: { fontFamily: "PineSans", color: "#56727d", fontSize: 10 },
  badge: {
    position: "absolute",
    top: -6,
    right: -12,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: "#ff443f",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  badgeText: { color: "white", fontSize: 9, fontFamily: "PineSans" },
});
