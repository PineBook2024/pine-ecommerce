import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Animated, {
  FadeInDown,
  useReducedMotion,
} from "react-native-reanimated";
import { api, useAuth } from "@/services/api";
import { useSettingsPreferences } from "@/services/settings-preferences";
import { HomeIcon, type HomeIconName } from "@/features/home/icon";
import banner from "../../../assets/auth/reading-banner-v3.png";
import journey from "../../../assets/home/reading-banner.png";
import logo from "../../../assets/images/pine-book-logo.webp";

type MenuItem = {
  title: string;
  description: string;
  icon: HomeIconName;
  href?: Href;
  action?: () => void;
  danger?: boolean;
};
function AccountGroup({ title, items }: { title: string; items: MenuItem[] }) {
  return (
    <View style={s.group}>
      <Text accessibilityRole="header" style={s.sectionTitle}>
        {title}
      </Text>
      <View style={s.menuCard}>
        {items.map((item, index) => (
          <Pressable
            key={item.title}
            accessibilityRole="button"
            accessibilityLabel={item.title}
            onPress={() =>
              item.href ? router.push(item.href) : item.action?.()
            }
            style={({ pressed }) => [
              s.menuRow,
              pressed && { backgroundColor: "#edf6f1" },
            ]}
          >
            <View style={[s.menuIcon, item.danger && s.dangerCircle]}>
              <HomeIcon
                name={item.icon}
                size={23}
                color={item.danger ? "#b3352d" : "#006c61"}
                filled={item.icon === "heart"}
              />
            </View>
            <View
              style={[s.menuCopy, index !== items.length - 1 && s.menuBorder]}
            >
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={[s.menuTitle, item.danger && s.dangerText]}>
                  {item.title}
                </Text>
                <Text style={s.menuDescription}>{item.description}</Text>
              </View>
              <HomeIcon name="chevron" size={18} color="#24464d" />
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const token = useAuth((state) => state.token);
  const ready = useAuth((state) => state.ready);
  const client = useQueryClient();
  const [panel, setPanel] = useState<"payments" | "genres" | "logout" | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (ready && !token) router.replace("/login");
  }, [ready, token]);
  const profile = useQuery({
    queryKey: ["mobile-profile", token],
    enabled: !!token,
    queryFn: () =>
      api<{ data: { id: number; name: string; email: string } }>(
        "account/profile",
      ),
  });
  const orders = useQuery({
    queryKey: ["mobile-profile-orders", token],
    enabled: !!token,
    queryFn: () => api<{ meta: { total: number } }>("orders"),
  });
  const library = useQuery({
    queryKey: ["mobile-profile-library", token],
    enabled: !!token,
    queryFn: () => api<{ data: { total: number } }>("library?status=active"),
  });
  const wishlist = useQuery({
    queryKey: ["mobile-detail-wishlist", token],
    enabled: !!token,
    queryFn: () => api<{ data: { id: number }[] }>("wishlist"),
  });
  const notifications = useQuery({
    queryKey: ["mobile-profile-notifications", token],
    enabled: !!token,
    queryFn: () =>
      api<{ data: { data: { read_at: string | null }[] } }>("notifications"),
  });
  const categories = useQuery({
    queryKey: ["profile-genres"],
    enabled: panel === "genres",
    queryFn: () =>
      api<{ data: { id: number; name: string; slug: string }[] }>("categories"),
  });
  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      void profile.refetch();
      void orders.refetch();
      void library.refetch();
      void wishlist.refetch();
      void notifications.refetch();
    }, [
      token,
      profile.refetch,
      orders.refetch,
      library.refetch,
      wishlist.refetch,
      notifications.refetch,
    ]),
  );
  const user = profile.data?.data;
  const initials =
    user?.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "…";
  const badges = useSettingsPreferences((state) => state.badges);
  const unread = badges
    ? (notifications.data?.data.data.filter((item) => !item.read_at).length ??
      0)
    : 0;
  async function refresh() {
    setRefreshing(true);
    await Promise.allSettled([
      profile.refetch(),
      orders.refetch(),
      library.refetch(),
      wishlist.refetch(),
      notifications.refetch(),
    ]);
    setRefreshing(false);
  }
  async function logout() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api("auth/logout", { method: "POST" });
      await useAuth.getState().setToken(null);
      client.clear();
      setPanel(null);
      router.replace("/login");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Sign out failed. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  const stats: {
    label: string;
    value: number | undefined;
    icon: HomeIconName;
    href: Href;
  }[] = [
    {
      label: "My Orders",
      value: orders.data?.meta.total,
      icon: "book",
      href: "/account/orders",
    },
    {
      label: "Library Books",
      value: library.data?.data.total,
      icon: "book",
      href: "/account/library",
    },
    {
      label: "Wishlist Items",
      value: wishlist.data?.data.length,
      icon: "heart",
      href: "/shop/wishlist" as Href,
    },
  ];
  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false, title: "My Profile" }} />
      <StatusBar style="light" />
      <View style={s.frame}>
        {!token ? (
          <View style={s.loading}>
            <ActivityIndicator
              color="#008779"
              accessibilityLabel="Loading your profile"
            />
          </View>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 100 + insets.bottom }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => void refresh()}
                tintColor="#008779"
              />
            }
          >
            <View
              style={[s.hero, { paddingTop: Math.max(insets.top, 20) + 10 }]}
            >
              <Image
                source={banner}
                contentFit="cover"
                contentPosition="right center"
                accessible={false}
                style={StyleSheet.absoluteFill}
              />
              <LinearGradient
                colors={["#004d4590", "#004d4540", "#003d3655"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <View style={s.topRow}>
                <View style={s.brand}>
                  <View style={s.logoClip}>
                    <Image
                      source={logo}
                      contentFit="contain"
                      accessible={false}
                      style={s.logo}
                    />
                  </View>
                  <View>
                    <Text style={s.brandName}>Pine Book Publishing</Text>
                    <Text style={s.tagline}>GOOD BOOKS. BRIGHTER DAYS.</Text>
                  </View>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Notifications"
                  onPress={() => router.push("/account/notifications")}
                  style={s.topButton}
                >
                  <HomeIcon name="bell" color="#fff" size={25} />
                  {unread ? (
                    <View style={s.dot}>
                      <Text style={s.dotText}>
                        {unread > 9 ? "9+" : unread}
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Account settings"
                  onPress={() => router.push("/account/settings")}
                  style={s.topButton}
                >
                  <HomeIcon name="settings" size={25} color="#fff" />
                </Pressable>
              </View>
              <View style={s.identity}>
                <View style={s.avatarWrap}>
                  <View
                    accessibilityRole="image"
                    accessibilityLabel={
                      user
                        ? user.name + " profile initials"
                        : "Profile initials"
                    }
                    style={s.avatar}
                  >
                    <LinearGradient
                      colors={["#e1ecdb", "#b6d8ca"]}
                      style={StyleSheet.absoluteFill}
                    />
                    <Text style={s.initials}>{initials}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Edit profile"
                    onPress={() => router.push("/account/profile")}
                    style={s.edit}
                  >
                    <HomeIcon name="edit" color="#fff" size={19} />
                  </Pressable>
                </View>
                <View style={s.identityText}>
                  {profile.isPending ? (
                    <ActivityIndicator
                      color="#fff"
                      accessibilityLabel="Loading account name"
                    />
                  ) : (
                    <Text accessibilityRole="header" style={s.name}>
                      {user?.name ?? "Your Profile"}
                    </Text>
                  )}
                  <View style={s.readerBadge}>
                    <HomeIcon name="crown" size={16} color="#153f42" />
                    <Text style={s.readerText}>Reader</Text>
                  </View>
                  <Text style={s.bio}>Books. Stories. Inspiration.</Text>
                </View>
              </View>
            </View>
            <Animated.View
              entering={reduced ? undefined : FadeInDown.duration(450)}
              style={s.content}
            >
              <View style={s.stats}>
                {stats.map((stat, index) => (
                  <Pressable
                    key={stat.label}
                    accessibilityRole="button"
                    accessibilityLabel={`${stat.label}: ${stat.value ?? "unavailable"}`}
                    onPress={() => router.push(stat.href)}
                    style={[s.stat, index !== 2 && s.statBorder]}
                  >
                    <View style={s.statIcon}>
                      <HomeIcon
                        name={stat.icon}
                        size={23}
                        filled={stat.icon === "heart"}
                      />
                    </View>
                    <View style={{ flexShrink: 1 }}>
                      <Text style={s.statValue}>{stat.value ?? "—"}</Text>
                      <Text style={s.statLabel}>{stat.label}</Text>
                    </View>
                  </Pressable>
                ))}
              </View>
              {profile.isError ||
              orders.isError ||
              library.isError ||
              wishlist.isError ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Retry profile data"
                  onPress={() => void refresh()}
                  style={s.errorNotice}
                >
                  <Text style={s.errorText}>
                    Some account information couldn’t be loaded. Tap to retry.
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="View My Library"
                onPress={() => router.push("/account/library")}
                style={s.journey}
              >
                <Image
                  source={journey}
                  contentFit="cover"
                  accessible={false}
                  style={StyleSheet.absoluteFill}
                />
                <LinearGradient
                  colors={["#f3efe5", "#f3efe5ef", "#f3efe500"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={StyleSheet.absoluteFill}
                />
                <View style={s.journeyCopy}>
                  <Text style={s.journeyTitle}>My Reading Journey</Text>
                  <Text style={s.journeyDescription}>
                    Exploring new worlds, one book at a time.
                  </Text>
                  <View style={s.journeyLink}>
                    <Text style={s.journeyLinkText}>View My Library</Text>
                    <HomeIcon name="arrow" size={17} />
                  </View>
                </View>
              </Pressable>
              <AccountGroup
                title="My Account"
                items={[
                  {
                    title: "Personal Information",
                    description: "View and update your profile details",
                    icon: "user",
                    href: "/account/profile",
                  },
                  {
                    title: "My Orders",
                    description: "Track, return, and view your orders",
                    icon: "box",
                    href: "/account/orders",
                  },
                  {
                    title: "Addresses",
                    description: "Manage your shipping addresses",
                    icon: "pin",
                    href: "/account/addresses",
                  },
                  {
                    title: "Payment Methods",
                    description: "Learn about your payment options",
                    icon: "card",
                    action: () => setPanel("payments"),
                  },
                ]}
              />
              <AccountGroup
                title="My Reading"
                items={[
                  {
                    title: "My Wishlist",
                    description: "View and manage your wishlist items",
                    icon: "heart",
                    href: "/shop/wishlist" as Href,
                  },
                  {
                    title: "Downloaded Books",
                    description: "Access your purchased digital library",
                    icon: "download",
                    href: "/account/library",
                  },
                  {
                    title: "Favorite Genres",
                    description: "Discover genres you love",
                    icon: "bookmark",
                    action: () => setPanel("genres"),
                  },
                ]}
              />
              <AccountGroup
                title="More"
                items={[
                  {
                    title: "Notifications",
                    description: "View your latest account updates",
                    icon: "bell",
                    href: "/account/notifications",
                  },
                  {
                    title: "Help & Support",
                    description: "Get help or contact our support team",
                    icon: "help",
                    href: "/account/support",
                  },
                  {
                    title: "Settings",
                    description: "Account preferences and security settings",
                    icon: "settings",
                    href: "/account/settings",
                  },
                  {
                    title: "Sign Out",
                    description: "Sign out from your account",
                    icon: "logout",
                    danger: true,
                    action: () => {
                      setError("");
                      setPanel("logout");
                    },
                  },
                ]}
              />
            </Animated.View>
          </ScrollView>
        )}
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
              ["Library", "book", "/account/library"],
              ["Profile", "user", "/account"],
            ] as const
          ).map(([label, icon, href]) => (
            <Pressable
              key={label}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: label === "Profile" }}
              aria-selected={label === "Profile"}
              onPress={() => {
                if (label !== "Profile") router.push(href);
              }}
              style={s.navItem}
            >
              <HomeIcon
                name={icon}
                size={25}
                color={label === "Profile" ? "#008377" : "#6d878d"}
                filled={label === "Profile"}
              />
              <Text
                style={[
                  s.navLabel,
                  label === "Profile" && {
                    color: "#008377",
                    fontWeight: "600",
                  },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      <Modal
        visible={panel !== null}
        transparent
        animationType={reduced ? "none" : "fade"}
        onRequestClose={() => {
          if (!busy) setPanel(null);
        }}
      >
        <View style={s.backdrop}>
          <View accessibilityViewIsModal style={s.modal}>
            <View style={s.modalHeader}>
              <Text accessibilityRole="header" style={s.modalTitle}>
                {panel === "payments"
                  ? "Payment Methods"
                  : panel === "genres"
                    ? "Explore Your Favorite Genres"
                    : "Sign Out?"}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close profile dialog"
                disabled={busy}
                onPress={() => setPanel(null)}
                style={s.topButton}
              >
                <HomeIcon name="close" size={23} />
              </Pressable>
            </View>
            {panel === "payments" ? (
              <>
                <View style={s.paymentIcon}>
                  <HomeIcon name="card" size={33} />
                </View>
                <Text style={s.modalBody}>
                  Available payment options are shown securely at checkout.
                  Saved payment methods are not available yet.
                </Text>
                <Text style={s.modalMuted}>
                  No card details are stored on your device. Live payments
                  remain disabled during sandbox testing.
                </Text>
              </>
            ) : panel === "genres" ? (
              <ScrollView contentContainerStyle={{ gap: 8 }}>
                <Text style={s.modalBody}>
                  Choose a genre to explore books from the catalog.
                </Text>
                {categories.isPending ? (
                  <ActivityIndicator
                    color="#008377"
                    accessibilityLabel="Loading genres"
                  />
                ) : categories.isError ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void categories.refetch()}
                    style={s.actionButton}
                  >
                    <Text style={s.actionText}>Retry loading genres</Text>
                  </Pressable>
                ) : (
                  categories.data?.data.map((category) => (
                    <Pressable
                      key={category.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Explore ${category.name}`}
                      onPress={() => {
                        setPanel(null);
                        router.push({
                          pathname: "/shop/[...path]",
                          params: { path: ["search"], category: category.slug },
                        });
                      }}
                      style={s.genreRow}
                    >
                      <Text style={s.genreName}>{category.name}</Text>
                      <HomeIcon name="chevron" size={17} />
                    </Pressable>
                  ))
                )}
              </ScrollView>
            ) : (
              <>
                <Text style={s.modalBody}>
                  You can sign in again any time to return to your books and
                  account.
                </Text>
                {error ? (
                  <Text accessibilityRole="alert" style={s.errorText}>
                    {error}
                  </Text>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Confirm Sign Out"
                  disabled={busy}
                  onPress={() => void logout()}
                  style={s.actionButton}
                >
                  {busy ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={s.actionText}>Sign Out</Text>
                  )}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => setPanel(null)}
                  style={s.cancel}
                >
                  <Text style={s.cancelText}>Stay Signed In</Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#f4f8f5" },
  frame: { flex: 1, width: "100%", maxWidth: 600, alignSelf: "center" },
  loading: { flex: 1, justifyContent: "center", alignItems: "center" },
  hero: {
    paddingHorizontal: 20,
    paddingBottom: 47,
    overflow: "hidden",
    borderBottomLeftRadius: 25,
    borderBottomRightRadius: 25,
    backgroundColor: "#005c53",
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: 18,
  },
  brand: { flex: 1, flexDirection: "row", alignItems: "center", gap: 5 },
  logoClip: { width: 28, height: 36, overflow: "hidden" },
  logo: { width: 80, height: 36 },
  brandName: {
    fontFamily: "PineDisplay",
    color: "#fffaf0",
    fontSize: 17,
    lineHeight: 24,
  },
  tagline: {
    fontFamily: "PineSans",
    fontSize: 6.2,
    letterSpacing: 1.3,
    color: "#f3f7e9",
  },
  topButton: {
    minWidth: 38,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: {
    position: "absolute",
    top: 3,
    right: 2,
    minWidth: 13,
    height: 13,
    borderRadius: 8,
    backgroundColor: "#e75b44",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 2,
  },
  dotText: {
    fontFamily: "PineSans",
    fontSize: 8,
    color: "#fff",
    fontWeight: "700",
  },
  identity: { flexDirection: "row", alignItems: "center", gap: 16 },
  avatarWrap: { width: 86, height: 86 },
  avatar: {
    width: 86,
    height: 86,
    borderRadius: 45,
    borderWidth: 2,
    borderColor: "#fff6df",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  initials: { fontFamily: "PineDisplay", fontSize: 35, color: "#07584f" },
  edit: {
    position: "absolute",
    bottom: 0,
    right: -2,
    width: 29,
    height: 29,
    borderRadius: 16,
    backgroundColor: "#00877a",
    borderWidth: 1.5,
    borderColor: "#f4fff8",
    alignItems: "center",
    justifyContent: "center",
  },
  identityText: { flex: 1, gap: 9 },
  name: {
    fontFamily: "PineDisplay",
    color: "#fff9eb",
    fontSize: 27,
    lineHeight: 32,
  },
  readerBadge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "#efcf8b",
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  readerText: {
    fontFamily: "PineSans",
    color: "#153f42",
    fontSize: 11,
    fontWeight: "600",
  },
  bio: {
    fontFamily: "PineSans",
    color: "#f7f7ea",
    fontSize: 11,
    lineHeight: 17,
  },
  content: { paddingHorizontal: 16 },
  stats: {
    marginTop: -29,
    flexDirection: "row",
    borderRadius: 17,
    paddingVertical: 15,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e3ebe6",
    boxShadow: "0px 3px 9px #123b4210",
    marginBottom: 12,
  },
  stat: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 9,
  },
  statBorder: { borderRightWidth: 1, borderRightColor: "#e0e8e5" },
  statIcon: {
    width: 32,
    height: 32,
    borderRadius: 18,
    backgroundColor: "#e1f0e9",
    alignItems: "center",
    justifyContent: "center",
  },
  statValue: {
    fontFamily: "PineDisplay",
    fontSize: 22,
    lineHeight: 27,
    color: "#123840",
  },
  statLabel: {
    fontFamily: "PineSans",
    fontSize: 8,
    lineHeight: 12,
    color: "#5d747c",
  },
  journey: {
    minHeight: 98,
    borderRadius: 14,
    overflow: "hidden",
    marginBottom: 3,
  },
  journeyCopy: { width: "78%", padding: 15 },
  journeyTitle: { fontFamily: "PineDisplay", color: "#153b43", fontSize: 21 },
  journeyDescription: {
    fontFamily: "PineSans",
    fontSize: 10,
    color: "#365661",
    lineHeight: 15,
    marginTop: 3,
  },
  journeyLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 9,
  },
  journeyLinkText: {
    fontFamily: "PineSans",
    fontSize: 12,
    fontWeight: "600",
    color: "#00756a",
  },
  group: { marginTop: 9 },
  sectionTitle: {
    fontFamily: "PineDisplay",
    fontSize: 22,
    color: "#123842",
    marginHorizontal: 4,
    marginBottom: 7,
  },
  menuCard: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2ebe5",
    borderRadius: 15,
    overflow: "hidden",
    boxShadow: "0px 2px 7px #123b4208",
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 10,
    gap: 12,
  },
  menuIcon: {
    width: 35,
    height: 35,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#e1f0e9",
  },
  menuCopy: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 61,
    paddingVertical: 10,
    marginRight: 12,
  },
  menuBorder: { borderBottomWidth: 1, borderBottomColor: "#e8eeeb" },
  menuTitle: {
    fontFamily: "PineSans",
    fontSize: 13,
    fontWeight: "600",
    color: "#163744",
  },
  menuDescription: {
    fontFamily: "PineSans",
    fontSize: 10,
    lineHeight: 15,
    color: "#647e86",
  },
  dangerCircle: { backgroundColor: "#fbe8e2" },
  dangerText: { color: "#ad3028" },
  nav: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    paddingTop: 9,
    backgroundColor: "#fcfefc",
    borderTopWidth: 1,
    borderTopColor: "#e1eae5",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    boxShadow: "0px -3px 12px #143b4210",
  },
  navItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    minHeight: 44,
  },
  navLabel: { fontFamily: "PineSans", fontSize: 11, color: "#557079" },
  errorNotice: {
    padding: 12,
    borderRadius: 10,
    backgroundColor: "#fff3ec",
    marginBottom: 10,
  },
  errorText: {
    fontFamily: "PineSans",
    color: "#a64036",
    fontSize: 12,
    lineHeight: 18,
  },
  backdrop: {
    flex: 1,
    justifyContent: "center",
    backgroundColor: "#003832aa",
    padding: 23,
  },
  modal: {
    maxHeight: "80%",
    width: "100%",
    maxWidth: 440,
    alignSelf: "center",
    backgroundColor: "#f9fcf9",
    padding: 20,
    borderRadius: 23,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 10,
  },
  modalTitle: {
    flex: 1,
    fontFamily: "PineDisplay",
    fontSize: 25,
    color: "#153d42",
  },
  modalBody: {
    fontFamily: "PineSans",
    color: "#375b62",
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 12,
  },
  modalMuted: {
    fontFamily: "PineSans",
    color: "#6e8386",
    fontSize: 11,
    lineHeight: 17,
  },
  paymentIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#e1efe8",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 15,
  },
  actionButton: {
    minHeight: 47,
    borderRadius: 24,
    backgroundColor: "#008375",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 12,
  },
  actionText: {
    color: "#fff",
    fontFamily: "PineSans",
    fontWeight: "600",
    fontSize: 14,
  },
  cancel: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 5,
  },
  cancelText: { color: "#32665e", fontFamily: "PineSans", fontSize: 13 },
  genreRow: {
    minHeight: 45,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#dce9e1",
    paddingHorizontal: 13,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  genreName: { fontFamily: "PineSans", color: "#195147", fontSize: 14 },
});
