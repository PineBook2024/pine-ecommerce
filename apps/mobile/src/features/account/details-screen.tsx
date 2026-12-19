import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Image } from "expo-image";
import { Stack, router, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { records } from "@books/api-client";
import { api, useAuth } from "@/services/api";
import { HomeIcon } from "@/features/home/icon";
import banner from "../../../assets/home/reading-header.png";

const tabs = [
  ["profile", "Contact"],
  ["addresses", "Addresses"],
  ["settings", "Settings"],
  ["switch-role", "Roles"],
  ["notifications", "Notifications"],
  ["support", "Support"],
] as const;
const titles: Record<string, string> = {
  profile: "Contact Information",
  addresses: "Your Addresses",
  "switch-role": "Your Reading & Writing",
  support: "How can we help?",
};
type Field = {
  name: string;
  label: string;
  optional?: boolean;
  multiline?: boolean;
};
function AccountForm({
  endpoint,
  fields,
  initial = {},
  method = "POST",
  title = "Save changes",
  onSaved,
}: {
  endpoint: string;
  fields: Field[];
  initial?: Record<string, string>;
  method?: string;
  title?: string;
  onSaved?: () => void;
}) {
  const [values, setValues] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const client = useQueryClient();
  async function save() {
    if (busy) return;
    const missing = fields.find((f) => !f.optional && !values[f.name]?.trim());
    if (missing) {
      setFailed(true);
      setMessage(`Please enter ${missing.label.toLowerCase()}.`);
      return;
    }
    if (
      values.country &&
      !["US", "CA"].includes(values.country.toUpperCase())
    ) {
      setFailed(true);
      setMessage("Please choose US or CA for your country.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      await api(endpoint, {
        method,
        body: JSON.stringify({
          ...values,
          ...(values.country ? { country: values.country.toUpperCase() } : {}),
        }),
      });
      await client.invalidateQueries();
      setFailed(false);
      setMessage(
        method === "PATCH"
          ? "Your contact information has been saved."
          : endpoint === "support"
            ? "Your request has been sent. We will be in touch."
            : "Your address has been saved.",
      );
      onSaved?.();
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 16 }}>
      {fields.map((field) => (
        <View key={field.name} style={{ gap: 7 }}>
          <Text style={s.label}>
            {field.label}
            {field.optional ? " (optional)" : ""}
          </Text>
          <TextInput
            accessibilityLabel={field.label}
            style={[
              s.input,
              field.multiline && { minHeight: 110, textAlignVertical: "top" },
            ]}
            value={values[field.name] ?? ""}
            onChangeText={(value) =>
              setValues((old) => ({ ...old, [field.name]: value }))
            }
            multiline={field.multiline}
            editable={!busy}
            maxLength={
              field.name === "body"
                ? 10000
                : field.name === "name" || field.name === "recipient"
                  ? 120
                  : 200
            }
            placeholderTextColor="#91a39c"
            autoCapitalize={
              field.name === "country" ? "characters" : "sentences"
            }
          />
        </View>
      ))}
      {message ? (
        <Text
          accessibilityRole="alert"
          style={[s.copy, { color: failed ? "#a43c35" : "#008377" }]}
        >
          {message}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => void save()}
        style={[s.primary, busy && { opacity: 0.6 }]}
      >
        {busy ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <>
            <HomeIcon
              name={endpoint === "support" ? "mail" : "check"}
              color="#fff"
              size={19}
            />
            <Text style={s.white}>{title}</Text>
          </>
        )}
      </Pressable>
    </View>
  );
}

export function AccountDetailsScreen({ section }: { section: string }) {
  const token = useAuth((s) => s.token);
  const insets = useSafeAreaInsets();
  const [notice, setNotice] = useState("");
  const [switching, setSwitching] = useState(false);
  const endpoint =
    section === "switch-role"
      ? "auth/me"
      : section === "support"
        ? "support"
        : `account/${section}`;
  const query = useQuery({
    queryKey: ["account-details", endpoint, token],
    queryFn: () => api<{ data: unknown }>(endpoint),
    enabled: !!token,
  });
  const profile = query.data?.data as
    | {
        name?: string;
        email?: string;
        sellers?: {
          id: number;
          display_name: string;
          status: string;
          membership_status: string;
        }[];
      }
    | undefined;
  async function selectSeller(id: number) {
    if (switching) return;
    setSwitching(true);
    try {
      await useAuth.getState().selectSeller(id);
      router.push("/seller/dashboard");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setSwitching(false);
    }
  }
  return (
    <KeyboardAvoidingView
      style={s.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 28 }}
      >
        <View style={[s.hero, { paddingTop: insets.top + 14 }]}>
          <Image
            source={banner}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
          />
          <View
            style={[StyleSheet.absoluteFill, { backgroundColor: "#003f36a6" }]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace("/account")
            }
            style={s.back}
          >
            <HomeIcon name="back" color="#fff8e8" />
          </Pressable>
          <Text style={s.eyebrow}>PINE BOOK PUBLISHING</Text>
          <Text style={s.title}>{titles[section] ?? "Your Account"}</Text>
          <Text style={s.subtitle}>A little care for your next chapter.</Text>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.tabs}
        >
          {tabs.map(([value, label]) => (
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: value === section }}
              key={value}
              onPress={() => {
                if (value !== section)
                  router.replace(`/account/${value}` as Href);
              }}
              style={[s.tab, value === section && s.selected]}
            >
              <Text style={[s.tabText, value === section && { color: "#fff" }]}>
                {label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        <View style={s.content}>
          {!token ? (
            <View style={s.card}>
              <HomeIcon name="user" size={32} />
              <Text style={s.heading}>Your account, your story</Text>
              <Text style={s.copy}>
                Sign in to manage your details and keep everything in one place.
              </Text>
              <Pressable
                onPress={() => router.push("/login")}
                style={s.primary}
              >
                <Text style={s.white}>Sign in</Text>
              </Pressable>
            </View>
          ) : query.isPending ? (
            <ActivityIndicator color="#008377" />
          ) : query.isError ? (
            <View style={s.card}>
              <Text accessibilityRole="alert" style={s.copy}>
                {query.error.message}
              </Text>
              <Pressable onPress={() => void query.refetch()} style={s.primary}>
                <Text style={s.white}>Try again</Text>
              </Pressable>
            </View>
          ) : (
            <>
              {section === "profile" ? (
                <View style={s.card}>
                  <View style={s.row}>
                    <View style={s.circle}>
                      <HomeIcon name="user" />
                    </View>
                    <Text style={s.heading}>Personal details</Text>
                  </View>
                  <Text style={s.copy}>
                    Your name appears on your account and orders.
                  </Text>
                  <AccountForm
                    key={token}
                    endpoint="account/profile"
                    method="PATCH"
                    initial={{ name: profile?.name ?? "" }}
                    fields={[{ name: "name", label: "Full name" }]}
                  />
                  <View style={s.divider} />
                  <Text style={s.label}>Email address</Text>
                  <View style={s.email}>
                    <HomeIcon name="mail" size={20} />
                    <Text style={[s.copy, { flex: 1 }]}>{profile?.email}</Text>
                    <HomeIcon name="lock" size={17} />
                  </View>
                  <Text style={s.copy}>
                    Your email is linked to your sign-in. Contact support if you
                    need to change it.
                  </Text>
                  <Pressable onPress={() => router.push("/account/support")}>
                    <Text style={s.link}>Contact support →</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      router.canGoBack()
                        ? router.back()
                        : router.replace("/account")
                    }
                    style={s.secondary}
                  >
                    <Text style={s.link}>Done</Text>
                  </Pressable>
                </View>
              ) : null}
              {section === "addresses" ? (
                <>
                  {records(query.data?.data).map((item) => (
                    <View key={String(item.id)} style={s.card}>
                      <View style={s.row}>
                        <HomeIcon name="pin" />
                        <Text style={s.heading}>{String(item.recipient)}</Text>
                      </View>
                      <Text style={s.copy}>
                        {[
                          item.line1,
                          item.line2,
                          item.city,
                          item.region,
                          item.postal_code,
                          item.country,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </Text>
                    </View>
                  ))}
                  <View style={s.card}>
                    <Text style={s.heading}>Add an address</Text>
                    <Text style={s.copy}>
                      Keep your delivery details ready for your next order.
                    </Text>
                    <AccountForm
                      endpoint="account/addresses"
                      title="Save address"
                      initial={{ country: "US" }}
                      fields={[
                        { name: "recipient", label: "Full name" },
                        { name: "line1", label: "Street address" },
                        {
                          name: "line2",
                          label: "Apartment / Suite",
                          optional: true,
                        },
                        { name: "city", label: "City" },
                        { name: "region", label: "State / Province" },
                        { name: "postal_code", label: "Postal code" },
                        { name: "country", label: "Country (US / CA)" },
                      ]}
                    />
                  </View>
                </>
              ) : null}
              {section === "support" ? (
                <>
                  <View style={s.card}>
                    <View style={s.row}>
                      <View style={s.circle}>
                        <HomeIcon name="help" />
                      </View>
                      <Text style={s.heading}>We're here for you</Text>
                    </View>
                    <Text style={s.copy}>
                      Questions about your order, books or account? Send us a
                      message.
                    </Text>
                    <AccountForm
                      endpoint="support"
                      title="Send request"
                      fields={[
                        { name: "subject", label: "Subject" },
                        {
                          name: "body",
                          label: "How can we help?",
                          multiline: true,
                        },
                      ]}
                    />
                  </View>
                  {records(query.data?.data).map((ticket) => (
                    <View key={String(ticket.id)} style={s.card}>
                      <Text style={s.label}>{String(ticket.subject)}</Text>
                      <Text style={s.copy}>
                        Request #{String(ticket.id)} · {String(ticket.status)}
                      </Text>
                    </View>
                  ))}
                </>
              ) : null}
              {section === "switch-role" ? (
                <View style={s.card}>
                  <HomeIcon name="book" size={32} />
                  <Text style={s.heading}>Choose your space</Text>
                  <Text style={s.copy}>
                    Discover your next read or manage your publishing journey.
                  </Text>
                  <Pressable
                    onPress={() => router.push("/shop")}
                    style={s.primary}
                  >
                    <Text style={s.white}>Continue as a reader</Text>
                  </Pressable>
                  {profile?.sellers?.map((seller) => (
                    <View key={seller.id} style={s.email}>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={s.label}>{seller.display_name}</Text>
                        <Text style={s.copy}>
                          {seller.status} · {seller.membership_status}
                        </Text>
                      </View>
                      {seller.status === "approved" &&
                      seller.membership_status === "active" ? (
                        <Pressable
                          disabled={switching}
                          onPress={() => void selectSeller(seller.id)}
                        >
                          <Text style={s.link}>Open studio →</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ))}
                  <Pressable
                    onPress={() => router.push("/seller/application")}
                    style={s.secondary}
                  >
                    <Text style={s.link}>Become a seller</Text>
                  </Pressable>
                  {notice ? (
                    <Text accessibilityRole="alert" style={s.copy}>
                      {notice}
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#f2f7f3" },
  hero: {
    paddingHorizontal: 22,
    paddingBottom: 28,
    overflow: "hidden",
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    backgroundColor: "#004c40",
  },
  back: { width: 44, height: 44, justifyContent: "center", marginBottom: 16 },
  eyebrow: {
    fontFamily: "PineSans",
    fontSize: 10,
    letterSpacing: 2,
    color: "#d4e6d5",
    marginBottom: 8,
  },
  title: {
    fontFamily: "PineDisplay",
    fontSize: 34,
    lineHeight: 41,
    color: "#fff8e8",
  },
  subtitle: {
    fontFamily: "PineSans",
    fontSize: 14,
    color: "#d5e7df",
    marginTop: 8,
  },
  tabs: { padding: 18, gap: 8 },
  tab: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    backgroundColor: "#fff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#dce9df",
  },
  selected: { backgroundColor: "#008377", borderColor: "#008377" },
  tabText: {
    fontFamily: "PineSans",
    fontSize: 12,
    fontWeight: "600",
    color: "#3c6560",
  },
  content: {
    paddingHorizontal: 18,
    gap: 16,
    width: "100%",
    maxWidth: 600,
    alignSelf: "center",
  },
  card: { backgroundColor: "#fff", padding: 22, borderRadius: 22, gap: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  circle: { padding: 12, borderRadius: 30, backgroundColor: "#e6f2ea" },
  heading: {
    fontFamily: "PineDisplay",
    fontSize: 24,
    color: "#173f38",
    flexShrink: 1,
  },
  label: {
    fontFamily: "PineSans",
    fontSize: 13,
    fontWeight: "600",
    color: "#284e47",
  },
  copy: {
    fontFamily: "PineSans",
    fontSize: 13,
    color: "#70857e",
    lineHeight: 20,
  },
  input: {
    borderWidth: 1,
    borderColor: "#d7e6dd",
    borderRadius: 12,
    backgroundColor: "#f7faf7",
    padding: 14,
    color: "#183e38",
    fontFamily: "PineSans",
    fontSize: 15,
    minHeight: 48,
  },
  primary: {
    minHeight: 48,
    borderRadius: 25,
    backgroundColor: "#008377",
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    alignItems: "center",
  },
  white: {
    fontFamily: "PineSans",
    fontSize: 14,
    fontWeight: "700",
    color: "#fff",
  },
  secondary: {
    minHeight: 46,
    borderRadius: 25,
    borderWidth: 1,
    borderColor: "#b5d5c5",
    alignItems: "center",
    justifyContent: "center",
  },
  link: {
    fontFamily: "PineSans",
    fontSize: 13,
    fontWeight: "600",
    color: "#008377",
  },
  divider: { height: 1, backgroundColor: "#e7eeea" },
  email: {
    backgroundColor: "#f3f8f4",
    borderRadius: 12,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
});
