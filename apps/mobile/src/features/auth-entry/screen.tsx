import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Link, router, Stack, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  FadeInDown,
  useReducedMotion,
} from "react-native-reanimated";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@books/api-client";
import { api, useAuth } from "@/services/api";
import readingScene from "../../../assets/auth/sign-in-reference.png";
import { SocialIcon } from "@/components/social-icon";
import { AuthIcon } from "./icons";
import { styles } from "./styles";
import { AuthBanner } from "./banner";

export function InputField({
  name,
  label,
  value,
  onChange,
  secret,
  register,
  onSubmit,
  error,
}: {
  name: "name" | "email" | "password" | "password_confirmation" | "otp";
  label: string;
  value: string;
  onChange: (value: string) => void;
  secret?: boolean;
  register: boolean;
  onSubmit?: () => void;
  error?: string;
}) {
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <View>
      <View
        style={[
          styles.field,
          focused && styles.fieldFocused,
          !!error && styles.fieldInvalid,
        ]}
      >
        <AuthIcon
          name={name === "email" ? "mail" : name === "name" ? "user" : "lock"}
          size={23}
        />
        <View style={styles.fieldContent}>
          <Text style={styles.fieldLabel}>{label}</Text>
          <TextInput
            accessibilityLabel={label}
            accessibilityHint={error}
            value={value}
            onChangeText={onChange}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            style={styles.input}
            placeholder={
              name === "email"
                ? "you@example.com"
                : name === "name"
                  ? "Your full name"
                  : name === "otp"
                    ? "000000"
                    : "Enter your password"
            }
            placeholderTextColor="#829296"
            secureTextEntry={!!secret && !visible}
            keyboardType={
              name === "email"
                ? "email-address"
                : name === "otp"
                  ? "number-pad"
                  : "default"
            }
            autoCapitalize={name === "name" ? "words" : "none"}
            autoCorrect={false}
            autoComplete={
              name === "email"
                ? "email"
                : name === "name"
                  ? "name"
                  : name === "otp"
                    ? "one-time-code"
                    : register
                      ? "new-password"
                      : "current-password"
            }
            maxLength={
              name === "otp"
                ? 6
                : name === "name"
                  ? 120
                  : name === "email"
                    ? 254
                    : undefined
            }
            returnKeyType={onSubmit ? "go" : "next"}
            onSubmitEditing={onSubmit}
          />
        </View>
        {secret ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
            accessibilityState={{ checked: visible }}
            onPress={() => setVisible((v) => !v)}
            style={styles.eye}
          >
            <AuthIcon name={visible ? "hidden" : "eye"} size={23} />
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

export function AuthEntryScreen({ register }: { register: boolean }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const {
    intent,
    next: destination,
    coupon,
  } = useLocalSearchParams<{
    intent?: string;
    next?: string;
    coupon?: string;
  }>();
  const [kind, setKind] = useState<"customer" | "seller">(
    intent === "seller" ? "seller" : "customer",
  );
  const [remember, setRemember] = useState(true);
  const [accepted, setAccepted] = useState(false);
  const [otpVisible, setOtpVisible] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    password_confirmation: "",
    otp: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [provider, setProvider] = useState<string | null>(null);
  const submitting = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const setToken = useAuth((s) => s.setToken);
  const selectSeller = useAuth((s) => s.selectSeller);
  const client = useQueryClient();
  const canvasWidth = Math.min(width, 600);
  const scale = canvasWidth / 744;
  function update(name: keyof typeof form, value: string) {
    setForm((old) => ({ ...old, [name]: value }));
    setErrors((old) => ({ ...old, [name]: "" }));
    setMessage("");
  }
  async function submit() {
    if (submitting.current) return;
    const next: Record<string, string> = {};
    if (register && !form.name.trim()) next.name = "Please enter your name.";
    if (
      !form.email.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())
    )
      next.email = "Please enter a valid email address.";
    if (!form.password) next.password = "Please enter your password.";
    if (
      register &&
      (form.password.length < 12 ||
        !/[a-z]/.test(form.password) ||
        !/[A-Z]/.test(form.password) ||
        !/[0-9]/.test(form.password))
    )
      next.password =
        "Use 12 or more characters, with uppercase, lowercase and a number.";
    if (register && form.password_confirmation !== form.password)
      next.password_confirmation = "Your passwords don’t match.";
    if (register && !accepted)
      next.terms = "Please agree to the Terms of Use and Privacy Policy.";
    if (form.otp && !/^\d{6}$/.test(form.otp))
      next.otp = "Enter the six-digit code from your authenticator.";
    setErrors(next);
    setMessage("");
    if (Object.keys(next).length) return;
    submitting.current = true;
    setBusy(true);
    Keyboard.dismiss();
    try {
      const result = await api<{ data: { token?: string } }>(
        `auth/${register ? "register" : "login"}`,
        {
          method: "POST",
          body: JSON.stringify({
            channel: "native",
            email: form.email.trim().toLowerCase(),
            password: form.password,
            ...(register
              ? {
                  name: form.name.trim(),
                  password_confirmation: form.password_confirmation,
                }
              : {}),
            ...(!register && form.otp ? { otp: form.otp } : {}),
          }),
        },
      );
      if (!result.data.token)
        throw new Error("We couldn’t complete sign-in. Please try again.");
      if (!mounted.current) return;
      await setToken(result.data.token, remember);
      client.clear();
      setForm({
        name: "",
        email: "",
        password: "",
        password_confirmation: "",
        otp: "",
      });
      if (kind === "seller") {
        const me = await api<{
          data: {
            sellers: {
              id: number;
              status: string;
              membership_status: string;
            }[];
          };
        }>("auth/me");
        const seller = me.data.sellers.find(
          (s) => s.status === "approved" && s.membership_status === "active",
        );
        if (seller) {
          await selectSeller(seller.id);
          router.replace("/seller");
        } else router.replace("/seller/application");
      } else if (destination === "checkout") {
        router.replace({
          pathname: "/shop/[...path]",
          params: { path: ["checkout"], ...(coupon ? { coupon } : {}) },
        });
      } else router.replace("/shop");
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof ApiError) {
        const fields = Object.fromEntries(
          Object.entries(error.fields).map(([key, values]) => [
            key,
            values.join(" "),
          ]),
        );
        setErrors(fields);
        if (fields.otp) setOtpVisible(true);
        setMessage(error.message);
      } else
        setMessage(
          error instanceof Error
            ? error.message
            : "We couldn’t connect. Please try again.",
        );
    } finally {
      submitting.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  const transition = register ? "login" : "register";
  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Stack.Screen
        options={{
          headerShown: false,
          title: register ? "Create your Pine account" : "Sign in to Pine",
        }}
      />
      <StatusBar style="light" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        <View style={styles.canvas}>
          <AuthBanner
            width={canvasWidth}
            variant={register ? "register" : "login"}
          />
          <Animated.View
            entering={reduced ? undefined : FadeInDown.duration(700).delay(100)}
            style={[
              styles.panel,
              {
                marginTop: -80 * scale,
                borderTopLeftRadius: 60 * scale,
                borderTopRightRadius: 60 * scale,
                paddingHorizontal: 56 * scale,
              },
            ]}
          >
            <View
              style={styles.tabs}
              accessibilityRole="tablist"
              accessibilityLabel="Account type"
            >
              {(["customer", "seller"] as const).map((value) => (
                <Pressable
                  key={value}
                  disabled={busy}
                  accessibilityRole="tab"
                  accessibilityLabel={
                    value === "customer" ? "Customer" : "Author / Seller"
                  }
                  accessibilityState={{ selected: kind === value }}
                  aria-selected={kind === value}
                  onPress={() => setKind(value)}
                  style={[styles.tab, kind === value && styles.tabActive]}
                >
                  {kind === value ? (
                    <LinearGradient
                      colors={["#006e65", "#11998c"]}
                      start={{ x: 0, y: 0.5 }}
                      end={{ x: 1, y: 0.5 }}
                      style={styles.fill}
                    />
                  ) : null}
                  <AuthIcon
                    name={value === "customer" ? "user" : "store"}
                    size={23}
                    color={kind === value ? "white" : "#173d46"}
                  />
                  <Text
                    style={[
                      styles.tabText,
                      kind === value && styles.tabTextActive,
                    ]}
                  >
                    {value === "customer" ? "Customer" : "Author / Seller"}
                  </Text>
                </Pressable>
              ))}
            </View>
            {kind === "seller" && register ? (
              <Text style={styles.sellerNote}>
                Start your author journey. Seller access follows email
                verification and application approval.
              </Text>
            ) : null}
            <View style={styles.fields}>
              {register ? (
                <InputField
                  name="name"
                  label="Full name"
                  value={form.name}
                  onChange={(v) => update("name", v)}
                  register
                  error={errors.name}
                />
              ) : null}
              <InputField
                name="email"
                label="Email address"
                value={form.email}
                onChange={(v) => update("email", v)}
                register={register}
                error={errors.email}
              />
              <InputField
                name="password"
                label="Password"
                value={form.password}
                onChange={(v) => update("password", v)}
                register={register}
                secret
                error={errors.password}
                onSubmit={register ? undefined : () => void submit()}
              />
              {register ? (
                <>
                  <Text style={styles.passwordHelp}>
                    At least 12 characters, including uppercase, lowercase and a
                    number.
                  </Text>
                  <InputField
                    name="password_confirmation"
                    label="Confirm password"
                    value={form.password_confirmation}
                    onChange={(v) => update("password_confirmation", v)}
                    register
                    secret
                    error={errors.password_confirmation}
                    onSubmit={() => void submit()}
                  />
                </>
              ) : null}
            </View>
            {!register ? (
              <View style={styles.options}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel="Keep me signed in"
                  accessibilityState={{ checked: remember }}
                  aria-checked={remember}
                  onPress={() => setRemember((v) => !v)}
                  style={styles.checkRow}
                >
                  <View style={[styles.checkbox, remember && styles.checked]}>
                    {remember ? (
                      <AuthIcon name="check" size={18} color="white" />
                    ) : null}
                  </View>
                  <Text style={styles.optionText}>Keep me signed in</Text>
                </Pressable>
                <Link href="/forgot-password" style={styles.forgot}>
                  Forgot password?
                </Link>
              </View>
            ) : (
              <View style={styles.consent}>
                <View style={styles.consentRow}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityLabel="I agree to the Terms of Use and Privacy Policy"
                    accessibilityState={{ checked: accepted }}
                    aria-checked={accepted}
                    onPress={() => setAccepted((v) => !v)}
                    style={styles.consentToggle}
                  >
                    <View style={[styles.checkbox, accepted && styles.checked]}>
                      {accepted ? (
                        <AuthIcon name="check" size={18} color="white" />
                      ) : null}
                    </View>
                  </Pressable>
                  <Text style={styles.legalCopy}>
                    I agree to the{" "}
                    <Link href="/shop/pages/terms" style={styles.legalLink}>
                      Terms of Use
                    </Link>{" "}
                    and{" "}
                    <Link href="/shop/pages/privacy" style={styles.legalLink}>
                      Privacy Policy
                    </Link>
                    .
                  </Text>
                </View>
                {errors.terms ? (
                  <Text style={styles.fieldError}>{errors.terms}</Text>
                ) : null}
              </View>
            )}
            {message || Object.values(errors).some(Boolean) ? (
              <View
                style={styles.errorBox}
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
              >
                <Text style={styles.errorText}>
                  {message ||
                    "Please check the highlighted fields and try again."}
                </Text>
              </View>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={register ? "Create Account" : "Sign In"}
              accessibilityState={{ disabled: busy, busy }}
              disabled={busy}
              onPress={() => void submit()}
              style={({ pressed }) => [
                styles.submit,
                (busy || pressed) && styles.pressed,
              ]}
            >
              <LinearGradient
                colors={["#00685f", "#159b8b"]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={styles.fill}
              />
              {busy ? (
                <ActivityIndicator
                  color="white"
                  accessibilityLabel="Signing in"
                />
              ) : (
                <>
                  <Text style={styles.submitText}>
                    {register ? "Create Account" : "Sign In"}
                  </Text>
                  <View style={styles.submitArrow}>
                    <AuthIcon name="arrow" color="white" size={24} />
                  </View>
                </>
              )}
            </Pressable>
            {!register ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    otpVisible
                      ? "Hide authenticator code"
                      : "Use an authenticator code"
                  }
                  onPress={() => setOtpVisible((v) => !v)}
                  style={styles.otpToggle}
                >
                  <Text style={styles.otpLabel}>
                    {otpVisible
                      ? "Hide authenticator code"
                      : "Use an authenticator code"}
                  </Text>
                </Pressable>
                {otpVisible ? (
                  <View style={styles.otpField}>
                    <InputField
                      name="otp"
                      label="Authenticator code"
                      value={form.otp}
                      onChange={(v) => update("otp", v)}
                      register={false}
                      error={errors.otp}
                      onSubmit={() => void submit()}
                    />
                  </View>
                ) : null}
              </>
            ) : null}
            <View style={styles.divider}>
              <View style={styles.rule} />
              <Text style={styles.dividerText}>or continue with</Text>
              <View style={styles.rule} />
            </View>
            <View style={styles.socialRow}>
              {(["Apple", "Google", "Facebook"] as const).map((name) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Continue with ${name}`}
                  key={name}
                  onPress={() => setProvider(name)}
                  style={({ pressed }) => [
                    styles.socialButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <SocialIcon name={name} width={26} height={27} />
                  <Text style={styles.socialLabel}>{name}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchText}>
                {register
                  ? "Already have an account?"
                  : "Don’t have an account?"}
              </Text>
              <Link
                href={{
                  pathname: "/(auth)/[authScreen]",
                  params: { authScreen: transition, intent: kind },
                }}
                style={styles.switchLink}
              >
                {register ? "Sign In" : "Create Account"} ›
              </Link>
            </View>
          </Animated.View>
          <View
            pointerEvents="none"
            style={[styles.bottomArt, { height: 180 * scale + insets.bottom }]}
          >
            <Image
              source={readingScene}
              accessible={false}
              contentFit="fill"
              style={{
                position: "absolute",
                width: 949 * scale,
                height: 1657 * scale,
                left: -104 * scale,
                top: -1430 * scale,
              }}
            />
          </View>
        </View>
      </ScrollView>
      <Modal
        visible={!!provider}
        transparent
        animationType={reduced ? "none" : "fade"}
        onRequestClose={() => setProvider(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard} accessibilityViewIsModal>
            <Text accessibilityRole="header" style={styles.modalTitle}>
              Your next chapter starts here
            </Text>
            <Text style={styles.modalBody}>
              {provider} sign-in isn’t available yet. Please continue with your
              email address.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Continue with email"
              onPress={() => setProvider(null)}
              style={styles.modalButton}
            >
              <Text style={styles.submitText}>Continue with email</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close sign-in options"
              onPress={() => setProvider(null)}
              style={styles.modalClose}
            >
              <Text style={styles.forgot}>
                Back to {register ? "registration" : "sign in"}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}
