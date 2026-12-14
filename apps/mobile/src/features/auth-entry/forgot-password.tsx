import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Link, Stack, useLocalSearchParams } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  FadeInDown,
  useReducedMotion,
} from "react-native-reanimated";
import { ApiError } from "@books/api-client";
import { api } from "@/services/api";
import { AuthBanner } from "./banner";
import { InputField } from "./screen";
import { AuthIcon } from "./icons";
import { styles } from "./styles";

export function ForgotPasswordScreen() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email?.slice(0, 254) ?? "");
  const [error, setError] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const canvasWidth = Math.min(width, 600);
  const scale = canvasWidth / 744;
  async function submit() {
    if (inFlight.current) return;
    const normalized = email.trim().toLowerCase();
    setError("");
    setFieldError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      setFieldError("Please enter a valid email address.");
      return;
    }
    inFlight.current = true;
    setBusy(true);
    Keyboard.dismiss();
    try {
      await api("auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: normalized }),
      });
      if (mounted.current) setSentTo(normalized);
    } catch (e) {
      if (mounted.current) {
        setError(
          e instanceof Error
            ? e.message
            : "We couldn’t send your request. Please try again.",
        );
        if (e instanceof ApiError && e.fields.email)
          setFieldError(e.fields.email.join(" "));
      }
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Stack.Screen
        options={{ headerShown: false, title: "Reset your Pine password" }}
      />
      <StatusBar style="light" />
      <ScrollView
        bounces={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        <View style={styles.canvas}>
          <AuthBanner width={canvasWidth} variant="forgot" />
          <Animated.View
            key={sentTo ? "sent" : "request"}
            entering={reduced ? undefined : FadeInDown.duration(550)}
            style={[
              styles.panel,
              {
                marginTop: -80 * scale,
                borderTopLeftRadius: 60 * scale,
                borderTopRightRadius: 60 * scale,
                paddingHorizontal: 56 * scale,
                paddingTop: 30 * scale,
                paddingBottom: Math.max(insets.bottom + 30, 38),
              },
            ]}
          >
            <View style={styles.recoveryIcon}>
              <AuthIcon
                name={sentTo ? "mail" : "lock"}
                size={28}
                color="#007c6e"
              />
            </View>
            <Text accessibilityRole="header" style={styles.recoveryTitle}>
              {sentTo ? "Check your inbox" : "A fresh start awaits"}
            </Text>
            {sentTo ? (
              <>
                <Text
                  accessibilityLiveRegion="polite"
                  style={styles.recoveryBody}
                >
                  If an account exists for{" "}
                  <Text style={styles.recoveryEmail}>{sentTo}</Text>, you’ll
                  receive a password reset link. Check your spam folder too.
                </Text>
                <View style={styles.recoveryNotice}>
                  <AuthIcon name="shield" size={22} color="#007c6e" />
                  <Text style={styles.recoveryNoticeText}>
                    For your privacy, we don’t confirm whether an email address
                    is registered.
                  </Text>
                </View>
                <Link href="/login" asChild>
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel="Back to Sign In"
                    style={styles.submit}
                  >
                    <LinearGradient
                      colors={["#00685f", "#159b8b"]}
                      start={{ x: 0, y: 0.5 }}
                      end={{ x: 1, y: 0.5 }}
                      style={styles.fill}
                    />
                    <Text style={styles.submitText}>Back to Sign In</Text>
                    <View style={styles.submitArrow}>
                      <AuthIcon name="arrow" color="white" size={24} />
                    </View>
                  </Pressable>
                </Link>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Try another email address"
                  onPress={() => {
                    setSentTo("");
                    setError("");
                    setFieldError("");
                  }}
                  style={styles.recoveryOther}
                >
                  <Text style={styles.forgot}>Try another email address</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={styles.recoveryBody}>
                  Enter the email address linked to your account. We’ll send you
                  a link to choose a new password.
                </Text>
                <InputField
                  name="email"
                  label="Email address"
                  value={email}
                  onChange={(v) => {
                    setEmail(v);
                    setError("");
                    setFieldError("");
                  }}
                  register={false}
                  error={fieldError}
                  onSubmit={() => void submit()}
                />
                {error ? (
                  <View
                    accessibilityRole="alert"
                    accessibilityLiveRegion="polite"
                    style={[styles.errorBox, { marginTop: 15 }]}
                  >
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Send reset link"
                  accessibilityState={{ disabled: busy, busy }}
                  disabled={busy}
                  onPress={() => void submit()}
                  style={({ pressed }) => [
                    styles.submit,
                    { marginTop: 21 },
                    (pressed || busy) && styles.pressed,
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
                      accessibilityLabel="Sending reset request"
                    />
                  ) : (
                    <>
                      <Text style={styles.submitText}>Send reset link</Text>
                      <View style={styles.submitArrow}>
                        <AuthIcon name="arrow" color="white" size={24} />
                      </View>
                    </>
                  )}
                </Pressable>
                <Link
                  href="/login"
                  style={[styles.forgot, styles.recoveryBack]}
                >
                  Back to Sign In
                </Link>
              </>
            )}
            <View style={styles.recoveryFooter}>
              <AuthIcon name="shield" size={18} color="#6f8b83" />
              <Text style={styles.recoveryFooterText}>
                A secure home for your next chapter.
              </Text>
            </View>
          </Animated.View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
