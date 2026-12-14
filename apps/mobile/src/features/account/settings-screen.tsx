import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useColorScheme,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Stack, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import Constants from "expo-constants";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Animated, {
  FadeInDown,
  useReducedMotion,
} from "react-native-reanimated";
import { api, useAuth } from "@/services/api";
import {
  useSettingsPreferences,
  type Appearance,
} from "@/services/settings-preferences";
import { HomeIcon, type HomeIconName } from "@/features/home/icon";
import { usePricingRefresh } from "@/features/seller-pricing/hooks";
import banner from "../../../assets/auth/reading-banner-v3.png";

type Panel = "security" | "language" | "downloads" | "about" | "logout" | null;
type Palette = {
  background: string;
  card: string;
  text: string;
  muted: string;
  border: string;
  circle: string;
  accent: string;
  input: string;
};
const light: Palette = {
  background: "#f4f7f3",
  card: "#fcfdfb",
  text: "#16343e",
  muted: "#778b95",
  border: "#e4ece8",
  circle: "#e0eee8",
  accent: "#007b6a",
  input: "#f4f8f5",
};
const night: Palette = {
  background: "#112a29",
  card: "#1b3835",
  text: "#f0f5ec",
  muted: "#aec2bc",
  border: "#31504a",
  circle: "#2a5148",
  accent: "#79dcc3",
  input: "#14312e",
};

export function SettingsScreen() {
  const token = useAuth((state) => state.token);
  const ready = useAuth((state) => state.ready);
  const preferences = useSettingsPreferences();
  const deviceTheme = useColorScheme();
  const dark =
    preferences.appearance === "dark" ||
    (preferences.appearance === "system" && deviceTheme === "dark");
  const p = dark ? night : light;
  const s = useMemo(() => styles(p), [p]);
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const client = useQueryClient();
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [secret, setSecret] = useState("");
  const lock = useRef(false);
  const profile = useQuery({
    queryKey: ["mobile-profile", token],
    enabled: !!token,
    queryFn: () =>
      api<{ data: { id: number; name: string; email: string } }>(
        "account/profile",
      ),
  });
  const security = useQuery({
    queryKey: ["mobile-settings-security", token],
    enabled: !!token && panel === "security",
    queryFn: () =>
      api<{ data: { mfa_confirmed: boolean; email_verified: boolean } }>(
        "auth/me",
      ),
  });
  const refresh = useCallback(
    () => (token ? profile.refetch() : Promise.resolve()),
    [token, profile.refetch],
  );
  usePricingRefresh(refresh);
  useEffect(() => {
    if (ready && !token) router.replace("/login");
  }, [ready, token]);
  const name = profile.data?.data.name ?? "Your account";
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
  function open(value: Panel) {
    setError("");
    setNotice("");
    setPanel(value);
  }
  function close() {
    if (lock.current) return;
    setPanel(null);
    setPassword("");
    setOtp("");
    setSecret("");
    setError("");
    setNotice("");
  }
  async function save(patch: { appearance?: Appearance; badges?: boolean }) {
    if (lock.current || !preferences.hydrated) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await preferences.save(patch);
    } catch {
      setError("Couldn’t save your preference. Please try again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function action(kind: "logout" | "two-factor" | "resend-verification") {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (kind === "logout") {
        await api("auth/logout", { method: "POST" });
        await useAuth.getState().setToken(null);
        client.clear();
        setPanel(null);
        router.replace("/login");
      } else if (kind === "two-factor") {
        const response = await api<{
          data: { secret?: string; message?: string };
        }>("auth/two-factor", {
          method: "POST",
          body: JSON.stringify({ password, ...(secret ? { otp } : {}) }),
        });
        if (response.data.secret) {
          setSecret(response.data.secret);
          setNotice(
            "Add this setup key to your authenticator app, then enter its six-digit code.",
          );
        } else {
          setPassword("");
          setSecret("");
          setOtp("");
          await useAuth.getState().setToken(null);
          client.clear();
          router.replace("/login");
        }
      } else {
        await api("auth/resend-verification", { method: "POST" });
        setNotice("Verification email requested. Check your inbox.");
      }
    } catch {
      setError(
        kind === "logout"
          ? "Sign out failed. Please try again."
          : "Unable to complete this request. Check your details and try again.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function row(
    title: string,
    description: string,
    icon: HomeIconName,
    onPress: () => void,
    last = false,
    right?: ReactNode,
  ) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        onPress={onPress}
        style={({ pressed }) => [s.row, pressed && { opacity: 0.65 }]}
      >
        <View style={s.circle}>
          <HomeIcon name={icon} size={24} color={p.accent} />
        </View>
        <View style={[s.rowBody, !last && s.line]}>
          <View style={s.rowCopy}>
            <Text style={s.rowTitle}>{title}</Text>
            <Text style={s.description}>{description}</Text>
          </View>
          {right ?? <HomeIcon name="chevron" size={17} color={p.muted} />}
        </View>
      </Pressable>
    );
  }
  const version = Constants.expoConfig?.version ?? "—";
  return (
    <View style={s.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 100 + insets.bottom }}
        refreshControl={
          <RefreshControl
            refreshing={profile.isRefetching}
            onRefresh={() => void refresh()}
            tintColor={p.accent}
          />
        }
        keyboardShouldPersistTaps="handled"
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
            colors={["#005b4cdd", "#005b4c00"]}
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
            <HomeIcon name="back" size={24} color="#fffdef" />
          </Pressable>
          <Text accessibilityRole="header" style={s.title}>
            Settings
          </Text>
          <Text style={s.subtitle}>
            Customize your experience{"\n"}with Pine Book Publishing.
          </Text>
        </View>
        <Animated.View
          entering={reduced ? undefined : FadeInDown.duration(300)}
          style={s.content}
        >
          <View style={s.profile}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit profile"
              onPress={() => router.push("/account/profile")}
              style={s.avatar}
            >
              <Text style={s.initials}>{initials}</Text>
              <View style={s.editAvatar}>
                <HomeIcon name="edit" size={11} color="white" />
              </View>
            </Pressable>
            <View style={{ flex: 1, gap: 4 }}>
              <Text accessibilityRole="header" style={s.name}>
                {profile.isPending ? "Loading…" : name}
              </Text>
              <Text style={s.email}>{profile.data?.data.email ?? ""}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit Profile"
              onPress={() => router.push("/account/profile")}
              style={s.edit}
            >
              <HomeIcon name="edit" size={15} color={p.accent} />
              <Text style={s.editText}>Edit Profile</Text>
            </Pressable>
          </View>
          {profile.isError ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void profile.refetch()}
              style={s.errorBox}
            >
              <Text style={s.error}>Profile unavailable. Tap to retry.</Text>
            </Pressable>
          ) : null}
          {!panel && error ? (
            <Text accessibilityRole="alert" style={s.error}>
              {error}
            </Text>
          ) : null}
          <Text accessibilityRole="header" style={s.label}>
            ACCOUNT
          </Text>
          <View style={s.group}>
            {row(
              "Personal Information",
              "Update your name and profile details",
              "user",
              () => router.push("/account/profile"),
            )}
            {row(
              "Password & Security",
              "Change password, enable 2FA",
              "lock",
              () => open("security"),
            )}
            {row(
              "Email Preferences",
              "Manage your email notifications",
              "mail",
              () => router.push("/account/marketing-preferences"),
            )}
            {row(
              "Addresses",
              "Manage your saved addresses",
              "bookmark",
              () => router.push("/account/addresses"),
              true,
            )}
          </View>
          <Text accessibilityRole="header" style={s.label}>
            APP PREFERENCES
          </Text>
          <View style={s.group}>
            <View style={s.row}>
              <View style={s.circle}>
                <HomeIcon name="moon" size={25} color={p.accent} />
              </View>
              <View style={[s.rowBody, s.line, { flexWrap: "wrap" }]}>
                <View style={s.rowCopy}>
                  <Text style={s.rowTitle}>Theme</Text>
                  <Text style={s.description}>Choose light or dark mode</Text>
                </View>
                <View
                  accessibilityRole="tablist"
                  accessibilityLabel="Settings theme"
                  style={s.segment}
                >
                  {(
                    [
                      { value: "light", icon: "sun", label: "Light" },
                      { value: "dark", icon: "moon", label: "Dark" },
                      { value: "system", icon: "monitor", label: "System" },
                    ] as const
                  ).map((item) => (
                    <Pressable
                      key={item.value}
                      accessibilityRole="tab"
                      accessibilityLabel={item.label}
                      accessibilityState={{
                        selected: preferences.appearance === item.value,
                      }}
                      disabled={busy || !preferences.hydrated}
                      onPress={() => void save({ appearance: item.value })}
                      style={[
                        s.themeTab,
                        preferences.appearance === item.value &&
                          s.selectedTheme,
                      ]}
                    >
                      <HomeIcon
                        name={item.icon}
                        size={17}
                        color={
                          preferences.appearance === item.value
                            ? "white"
                            : p.accent
                        }
                      />
                      <Text
                        style={[
                          s.themeText,
                          preferences.appearance === item.value && {
                            color: "white",
                          },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>
            {row(
              "Language",
              "Select your preferred language",
              "language",
              () => open("language"),
              false,
              <View style={s.trailing}>
                <Text style={s.editText}>English</Text>
                <HomeIcon name="chevron" size={17} color={p.muted} />
              </View>,
            )}
            <View style={s.row}>
              <View style={s.circle}>
                <HomeIcon name="bell" size={24} color={p.accent} />
              </View>
              <View style={[s.rowBody, s.line]}>
                <View style={s.rowCopy}>
                  <Text style={s.rowTitle}>Notifications</Text>
                  <Text style={s.description}>
                    Show unread notification badges
                  </Text>
                </View>
                <Switch
                  accessibilityLabel="Unread notification badges"
                  value={preferences.badges}
                  disabled={busy || !preferences.hydrated}
                  onValueChange={(value) => void save({ badges: value })}
                  trackColor={{ false: p.border, true: "#008477" }}
                  thumbColor="#fff"
                />
              </View>
            </View>
            {row(
              "Download Settings",
              "Manage your purchased downloads",
              "download",
              () => open("downloads"),
              true,
            )}
          </View>
          <Text accessibilityRole="header" style={s.label}>
            SUPPORT
          </Text>
          <View style={s.group}>
            {row("Help & Support", "Get help, contact us", "headphones", () =>
              router.push("/account/support"),
            )}
            {row("Privacy Policy", "Read our privacy policy", "shield", () =>
              router.push("/shop/pages/privacy"),
            )}
            {row(
              "Terms & Conditions",
              "Read our terms and conditions",
              "file",
              () => router.push("/shop/pages/terms"),
            )}
            {row(
              "About Pine Book Publishing",
              `App version ${version}`,
              "info",
              () => open("about"),
              true,
            )}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sign Out"
            onPress={() => open("logout")}
            style={s.logout}
          >
            <LinearGradient
              colors={["#00695e", "#079782"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={s.logoutInner}
            >
              <HomeIcon name="logout" size={23} color="white" />
              <Text style={s.logoutText}>Sign Out</Text>
            </LinearGradient>
          </Pressable>
        </Animated.View>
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
            { label: "Profile", icon: "user", href: "/account" },
          ] as const
        ).map((item) => (
          <Pressable
            key={item.label}
            accessibilityRole="tab"
            accessibilityState={{ selected: item.icon === "user" }}
            onPress={() => router.push(item.href)}
            style={s.navItem}
          >
            <HomeIcon
              name={item.icon}
              size={25}
              color={item.icon === "user" ? p.accent : p.muted}
              filled={item.icon === "user"}
            />
            <Text
              style={[s.navText, item.icon === "user" && { color: p.accent }]}
            >
              {item.label}
            </Text>
          </Pressable>
        ))}
      </View>
      <Modal
        visible={!!panel}
        transparent
        animationType={reduced ? "none" : "fade"}
        onRequestClose={close}
      >
        <View style={s.overlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss settings dialog"
            onPress={close}
            style={StyleSheet.absoluteFill}
          />
          <View style={s.dialog} accessibilityViewIsModal>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 15 }}
            >
              <View style={s.dialogTop}>
                <Text accessibilityRole="header" style={s.dialogTitle}>
                  {panel === "logout"
                    ? "Sign out?"
                    : panel === "security"
                      ? "Password & Security"
                      : panel === "language"
                        ? "Language"
                        : panel === "downloads"
                          ? "Download Settings"
                          : "Pine Book Publishing"}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close settings dialog"
                  disabled={busy}
                  onPress={close}
                  style={{ padding: 6 }}
                >
                  <HomeIcon name="close" size={22} color={p.accent} />
                </Pressable>
              </View>
              {panel === "logout" ? (
                <>
                  <Text style={s.dialogText}>
                    You can sign back in anytime to continue your reading
                    journey.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Confirm sign out"
                    disabled={busy}
                    onPress={() => void action("logout")}
                    style={s.primary}
                  >
                    <Text style={s.white}>
                      {busy ? "Signing out…" : "Sign out"}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={close}
                    style={s.secondary}
                  >
                    <Text style={s.editText}>Stay signed in</Text>
                  </Pressable>
                </>
              ) : null}
              {panel === "language" ? (
                <>
                  <View style={s.option}>
                    <Text style={s.rowTitle}>English</Text>
                    <HomeIcon name="check" color={p.accent} size={21} />
                  </View>
                  <Text style={s.dialogText}>
                    English is currently the available app language.
                  </Text>
                </>
              ) : null}
              {panel === "downloads" ? (
                <>
                  <HomeIcon name="download" size={34} color={p.accent} />
                  <Text style={s.dialogText}>
                    Open an edition in My Library to securely download your
                    purchased file. Choose where to save it using your device’s
                    Files or reading app.
                  </Text>
                  <Text style={s.dialogText}>
                    Saved files and storage are managed by your device. In-app
                    offline storage and download quality controls aren’t
                    available yet.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      close();
                      router.push("/account/library");
                    }}
                    style={s.primary}
                  >
                    <Text style={s.white}>Open My Library</Text>
                  </Pressable>
                </>
              ) : null}
              {panel === "about" ? (
                <>
                  <Text style={s.dialogText}>Good Books. Brighter Days.</Text>
                  <Text style={s.dialogText}>
                    Discover independent voices, thoughtful stories and your
                    next great read.
                  </Text>
                  <Text style={s.editText}>Version {version}</Text>
                </>
              ) : null}
              {panel === "security" ? (
                <>
                  {security.isPending ? (
                    <ActivityIndicator color={p.accent} />
                  ) : security.isError ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void security.refetch()}
                      style={s.secondary}
                    >
                      <Text style={s.editText}>Retry security status</Text>
                    </Pressable>
                  ) : (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          close();
                          router.push("/forgot-password");
                        }}
                        style={s.option}
                      >
                        <HomeIcon name="lock" color={p.accent} size={21} />
                        <Text style={s.rowTitle}>Reset password</Text>
                        <HomeIcon name="chevron" color={p.accent} size={18} />
                      </Pressable>
                      <Text style={s.rowTitle}>Two-factor authentication</Text>
                      {security.data?.data.mfa_confirmed ? (
                        <Text style={s.dialogText}>
                          Your account is protected with an authenticator app.
                        </Text>
                      ) : (
                        <>
                          <Text style={s.dialogText}>
                            Add an authenticator app for extra security.
                            Enabling it signs you out of all sessions.
                          </Text>
                          <TextInput
                            accessibilityLabel="Current password"
                            placeholder="Current password"
                            placeholderTextColor={p.muted}
                            secureTextEntry
                            value={password}
                            onChangeText={setPassword}
                            editable={!busy}
                            style={s.input}
                            autoCapitalize="none"
                            autoComplete="current-password"
                          />
                          {secret ? (
                            <>
                              <Text selectable style={s.secret}>
                                {secret}
                              </Text>
                              <TextInput
                                accessibilityLabel="Authenticator code"
                                placeholder="Six-digit authenticator code"
                                placeholderTextColor={p.muted}
                                value={otp}
                                onChangeText={setOtp}
                                keyboardType="number-pad"
                                maxLength={6}
                                editable={!busy}
                                style={s.input}
                                autoComplete="one-time-code"
                              />
                            </>
                          ) : null}
                          <Pressable
                            accessibilityRole="button"
                            disabled={
                              busy ||
                              !password ||
                              (!!secret && otp.length !== 6)
                            }
                            onPress={() => void action("two-factor")}
                            style={[
                              s.primary,
                              (busy ||
                                !password ||
                                (!!secret && otp.length !== 6)) && {
                                opacity: 0.5,
                              },
                            ]}
                          >
                            <Text style={s.white}>
                              {busy
                                ? "Please wait…"
                                : secret
                                  ? "Confirm authenticator"
                                  : "Set up authenticator"}
                            </Text>
                          </Pressable>
                        </>
                      )}
                      {!security.data?.data.email_verified ? (
                        <Pressable
                          accessibilityRole="button"
                          disabled={busy}
                          onPress={() => void action("resend-verification")}
                          style={s.secondary}
                        >
                          <Text style={s.editText}>
                            Resend verification email
                          </Text>
                        </Pressable>
                      ) : null}
                    </>
                  )}
                </>
              ) : null}
              {notice ? (
                <Text accessibilityLiveRegion="polite" style={s.dialogText}>
                  {notice}
                </Text>
              ) : null}
              {error ? (
                <Text accessibilityRole="alert" style={s.error}>
                  {error}
                </Text>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}
function styles(p: Palette) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: p.background },
    hero: {
      paddingHorizontal: 27,
      paddingBottom: 55,
      minHeight: 230,
      backgroundColor: "#005b4c",
      overflow: "hidden",
    },
    back: { width: 44, height: 44, justifyContent: "center", marginLeft: -15 },
    title: {
      fontFamily: "PineDisplay",
      color: "#fffdf0",
      fontSize: 38,
      marginTop: 3,
      marginBottom: 8,
    },
    subtitle: {
      fontFamily: "PineSans",
      color: "#fffef4",
      fontSize: 14,
      lineHeight: 20,
      maxWidth: "75%",
    },
    content: {
      backgroundColor: p.background,
      borderTopLeftRadius: 27,
      borderTopRightRadius: 27,
      marginTop: -25,
      paddingHorizontal: 14,
      paddingTop: 5,
    },
    profile: {
      borderRadius: 20,
      padding: 13,
      backgroundColor: p.card,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 89,
      boxShadow: "0 3px 15px #153b3510",
    },
    avatar: {
      width: 53,
      height: 53,
      borderRadius: 28,
      backgroundColor: p.circle,
      alignItems: "center",
      justifyContent: "center",
    },
    initials: { color: p.accent, fontFamily: "PineDisplay", fontSize: 23 },
    editAvatar: {
      position: "absolute",
      bottom: -1,
      right: -1,
      backgroundColor: "#008675",
      padding: 4,
      borderRadius: 12,
      borderWidth: 2,
      borderColor: p.card,
    },
    name: { fontFamily: "PineDisplay", color: p.text, fontSize: 22 },
    email: { fontFamily: "PineSans", color: p.muted, fontSize: 11 },
    edit: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      backgroundColor: p.circle,
      paddingVertical: 11,
      paddingHorizontal: 10,
      borderRadius: 22,
    },
    editText: { fontFamily: "PineSans", color: p.accent, fontSize: 12 },
    label: {
      color: p.muted,
      fontFamily: "PineSans",
      fontSize: 11,
      fontWeight: "600",
      letterSpacing: 0.6,
      paddingHorizontal: 13,
      marginTop: 20,
      marginBottom: 8,
    },
    group: {
      backgroundColor: p.card,
      borderRadius: 21,
      paddingHorizontal: 12,
      boxShadow: "0 3px 15px #153b3508",
    },
    row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64 },
    circle: {
      width: 43,
      height: 43,
      backgroundColor: p.circle,
      borderRadius: 24,
      justifyContent: "center",
      alignItems: "center",
    },
    rowBody: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 12,
      gap: 8,
      minHeight: 64,
    },
    rowCopy: { flex: 1, minWidth: 90, gap: 3 },
    line: { borderBottomWidth: 1, borderBottomColor: p.border },
    rowTitle: {
      fontFamily: "PineSans",
      color: p.text,
      fontSize: 14,
      fontWeight: "600",
    },
    description: {
      fontFamily: "PineSans",
      color: p.muted,
      fontSize: 11,
      lineHeight: 16,
    },
    trailing: { flexDirection: "row", alignItems: "center", gap: 8 },
    segment: {
      backgroundColor: p.circle,
      borderRadius: 14,
      flexDirection: "row",
      padding: 2,
      gap: 1,
    },
    themeTab: {
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      gap: 3,
      minWidth: 39,
      minHeight: 43,
      paddingHorizontal: 5,
    },
    selectedTheme: { backgroundColor: "#008573" },
    themeText: { fontFamily: "PineSans", color: p.accent, fontSize: 9 },
    logout: {
      borderRadius: 26,
      overflow: "hidden",
      marginTop: 14,
      marginHorizontal: 6,
    },
    logoutInner: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 13,
      minHeight: 52,
    },
    logoutText: { color: "white", fontFamily: "PineSans", fontSize: 17 },
    nav: {
      position: "absolute",
      bottom: 0,
      left: 0,
      right: 0,
      backgroundColor: p.card,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      borderTopWidth: 1,
      borderColor: p.border,
      flexDirection: "row",
      paddingTop: 12,
    },
    navItem: { flex: 1, alignItems: "center", gap: 5, minHeight: 48 },
    navText: { fontFamily: "PineSans", color: p.muted, fontSize: 11 },
    overlay: {
      flex: 1,
      justifyContent: "center",
      backgroundColor: "#002d3288",
      padding: 20,
    },
    dialog: {
      backgroundColor: p.card,
      borderRadius: 23,
      padding: 22,
      maxHeight: "85%",
    },
    dialogTop: {
      flexDirection: "row",
      gap: 10,
      alignItems: "center",
      justifyContent: "space-between",
    },
    dialogTitle: {
      fontFamily: "PineDisplay",
      color: p.text,
      fontSize: 25,
      flexShrink: 1,
    },
    dialogText: {
      fontFamily: "PineSans",
      color: p.muted,
      fontSize: 14,
      lineHeight: 21,
    },
    option: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderColor: p.border,
    },
    primary: {
      backgroundColor: "#008474",
      padding: 14,
      borderRadius: 22,
      alignItems: "center",
    },
    secondary: {
      borderWidth: 1,
      borderColor: p.border,
      padding: 14,
      borderRadius: 22,
      alignItems: "center",
    },
    white: { color: "white", fontFamily: "PineSans", fontSize: 14 },
    error: {
      color: "#c44c48",
      fontFamily: "PineSans",
      fontSize: 13,
      lineHeight: 20,
    },
    errorBox: { padding: 12 },
    input: {
      borderWidth: 1,
      borderColor: p.border,
      backgroundColor: p.input,
      padding: 13,
      borderRadius: 13,
      fontFamily: "PineSans",
      fontSize: 14,
      color: p.text,
    },
    secret: {
      backgroundColor: p.circle,
      padding: 14,
      color: p.accent,
      fontSize: 16,
      letterSpacing: 1,
      borderRadius: 12,
    },
  });
}
