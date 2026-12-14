import { View, Text, Pressable } from "react-native";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";
import banner from "../../../assets/auth/reading-banner-v3.png";
import pineLogo from "../../../assets/images/pine-book-logo.webp";
import { AuthIcon } from "./icons";
import { styles } from "./styles";

export function AuthBanner({
  width,
  variant,
}: {
  width: number;
  variant: "login" | "register" | "forgot";
}) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const scale = Math.min(width, 600) / 744;
  // Reference coordinates are measured inside the phone, excluding its frame.
  const safeOffset = Math.max(0, insets.top - 82 * scale);
  const title =
    variant === "login"
      ? "Welcome "
      : variant === "register"
        ? "Your Next "
        : "Forgot ";
  const accent =
    variant === "login"
      ? "Back"
      : variant === "register"
        ? "Chapter"
        : "Password?";
  const description =
    variant === "login"
      ? "Sign in to continue your\nreading journey."
      : variant === "register"
        ? "Create an account and begin\nyour reading journey."
        : "Let’s help you get back\nto your reading journey.";
  return (
    <View style={[styles.hero, { height: 606 * scale + safeOffset }]}>
      <Image
        source={banner}
        accessible={false}
        contentFit="fill"
        style={styles.fill}
      />
      <Image
        source={banner}
        accessible={false}
        contentFit="fill"
        style={{
          position: "absolute",
          top: safeOffset,
          left: 0,
          right: 0,
          height: 566 * scale,
        }}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          variant === "forgot" ? "Back to sign in" : "Back to welcome"
        }
        onPress={() => router.replace(variant === "forgot" ? "/login" : "/")}
        style={[styles.back, { left: 8 * scale, top: 68 * scale + safeOffset }]}
      >
        <AuthIcon name="back" size={Math.max(18, 32 * scale)} color="white" />
      </Pressable>
      <Animated.View
        entering={reduced ? undefined : FadeIn.duration(500)}
        style={{
          position: "absolute",
          left: 0,
          top: safeOffset,
          right: 0,
          bottom: 0,
        }}
      >
        <View
          style={{
            position: "absolute",
            left: 56 * scale,
            top: 140 * scale,
            width: 115 * scale,
            height: 132 * scale,
            overflow: "hidden",
          }}
        >
          <Image
            source={pineLogo}
            accessible={true}
            accessibilityLabel="Pine Book Publishing logo"
            contentFit="contain"
            style={{
              position: "absolute",
              left: -4.8 * scale,
              width: 302.4 * scale,
              height: 132 * scale,
            }}
          />
        </View>
        <View
          style={{
            position: "absolute",
            top: 300 * scale,
            left: 56 * scale,
            right: 15 * scale,
          }}
        >
          <Text
            accessibilityRole="header"
            style={[
              styles.title,
              {
                fontSize: (variant === "login" ? 60 : 52) * scale,
                lineHeight: 74 * scale,
                letterSpacing: -0.6 * scale,
              },
            ]}
          >
            {title}
            <Text style={styles.gold}>{accent}</Text>
          </Text>
          <Text
            style={[
              styles.subtitle,
              {
                fontSize: 28 * scale,
                lineHeight: 39 * scale,
                marginTop: 7 * scale,
              },
            ]}
          >
            {description}
          </Text>
        </View>
      </Animated.View>
    </View>
  );
}
