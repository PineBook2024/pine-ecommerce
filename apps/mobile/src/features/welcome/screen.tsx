import { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Image } from "expo-image";
import { Stack, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeInUp,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useAuth } from "@/services/api";
import background from "../../../assets/welcome/splash-background.png";
import pineLogo from "../../../assets/images/pine-book-logo.webp";
import { SocialIcon } from "@/components/social-icon";
import { FeatureIcon } from "./feature-icon";

const slides = [
  {
    title: "Discover\nStories\nfor a Brighter\nTomorrow",
    description:
      "Books, authors, and ideas\nthat inspire, inform and\nbring us closer.",
  },
  {
    title: "Stories That\nBring Us\nCloser",
    description:
      "Find fresh perspectives\nand thoughtful stories for\nevery chapter of life.",
  },
  {
    title: "Read Something\nThat Stays\nWith You",
    description:
      "From a quiet morning\nto your next adventure,\nkeep a story close.",
  },
  {
    title: "Independent\nVoices.\nExtraordinary\nStories.",
    description:
      "Discover new favourites\nand support the authors\nwho bring them to life.",
  },
];
const features = [
  { icon: "book", title: "Books", description: "All Formats" },
  { icon: "headphones", title: "Audiobooks", description: "Listen Anywhere" },
  { icon: "file", title: "eBooks", description: "Instant Access" },
  { icon: "bag", title: "Marketplace", description: "Support Authors" },
] as const;
const providers = ["Apple", "Google", "Facebook"] as const;

function WelcomeButton({
  label,
  primary,
  unit,
  onPress,
}: {
  label: string;
  primary?: boolean;
  unit: number;
  onPress: () => void;
}) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));
  return (
    <Animated.View style={animatedStyle}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        onPressIn={() => {
          scale.value = withTiming(reduced ? 1 : 0.98, { duration: 100 });
        }}
        onPressOut={() => {
          scale.value = withTiming(1, { duration: 160 });
        }}
        style={({ pressed }) => [
          styles.button,
          { minHeight: Math.max(44, 72 * unit), borderRadius: 44 * unit },
          primary ? styles.primary : styles.secondary,
          pressed && styles.pressed,
        ]}
      >
        <Text
          style={[
            primary ? styles.primaryText : styles.secondaryText,
            { fontSize: 27 * unit, lineHeight: 32 * unit },
          ]}
        >
          {label}
        </Text>
        {primary ? (
          <FeatureIcon name="arrow" size={29 * unit} color="#082e40" />
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

export function WelcomeScreen() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const token = useAuth((s) => s.token);
  const [slide, setSlide] = useState(0);
  const [provider, setProvider] = useState<string | null>(null);
  useEffect(() => {
    if (provider !== null) return;
    const timer = setTimeout(
      () => setSlide((current) => (current + 1) % slides.length),
      6000,
    );
    return () => clearTimeout(timer);
  }, [slide, provider]);
  const canvasWidth = Math.min(width, 600);
  const canvasHeight = Math.max(height, canvasWidth * 2.13);
  const usableHeight = canvasHeight - Math.max(insets.bottom, 12);
  const x = canvasWidth / 720;
  const y = usableHeight / 1636;
  const unit = Math.min(x, y);
  const circleSize = Math.max(44, 75 * unit);
  const navigate = (path: "/register" | "/login" | "/shop") =>
    router.replace(token ? "/shop" : path);
  return (
    <View style={styles.root}>
      <Stack.Screen
        options={{
          headerShown: false,
          title: "Welcome to Pine Book Publishing",
        }}
      />
      <StatusBar style="light" />
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        <View style={[styles.canvas, { height: canvasHeight }]}>
          <Animated.View
            entering={reduced ? undefined : FadeIn.duration(700)}
            style={StyleSheet.absoluteFill}
          >
            <Image
              source={background}
              accessible={false}
              contentFit="fill"
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Skip welcome and explore books"
            onPress={() => navigate("/shop")}
            style={[
              styles.skip,
              { top: Math.max(insets.top + 5, 106 * y), right: 28 * x },
            ]}
          >
            <Text style={[styles.skipLabel, { fontSize: 26 * unit }]}>
              Skip
            </Text>
            <FeatureIcon name="chevron" size={28 * unit} color="white" />
          </Pressable>
          <Animated.View
            entering={reduced ? undefined : FadeInUp.duration(650)}
            style={[
              styles.brand,
              { left: 47 * x, top: 130 * y, right: 200 * x },
            ]}
          >
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel="Pine Book Publishing logo"
              style={{
                width: 126 * x,
                height: 144 * x,
                overflow: "hidden",
              }}
            >
              <Image
                source={pineLogo}
                accessible={false}
                contentFit="contain"
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  width: 330 * x,
                  height: 144 * x,
                }}
              />
            </View>
          </Animated.View>
          <Animated.View
            key={slide}
            entering={
              reduced
                ? undefined
                : FadeInDown.duration(600).delay(slide === 0 ? 120 : 0)
            }
            style={[
              styles.story,
              { left: 47 * x, top: 325 * y, width: 475 * x },
            ]}
          >
            <Text
              accessibilityRole="header"
              style={[
                styles.headline,
                {
                  fontSize: (slide === 0 ? 80 : 72) * unit,
                  lineHeight: 80 * unit,
                  letterSpacing: -1.8 * unit,
                },
              ]}
            >
              {slide === 0 ? (
                <>
                  Discover{"\n"}Stories{"\n"}for a{" "}
                  <Text style={styles.highlight}>Brighter</Text>
                  {"\n"}Tomorrow
                </>
              ) : (
                slides[slide].title
              )}
            </Text>
          </Animated.View>
          <Animated.View
            key={`description-${slide}`}
            entering={reduced ? undefined : FadeIn.duration(700).delay(200)}
            style={{
              position: "absolute",
              left: 47 * x,
              top: 669 * y,
              width: 365 * x,
            }}
          >
            <Text
              style={[
                styles.description,
                { fontSize: 28 * unit, lineHeight: 38 * unit },
              ]}
            >
              {slides[slide].description}
            </Text>
          </Animated.View>
          <View
            accessible={false}
            style={[
              styles.accentTrack,
              {
                left: 47 * x,
                top: 810 * y,
                width: 130 * x,
                height: Math.max(3, 6 * unit),
              },
            ]}
          >
            <View
              style={[styles.accentFill, { width: `${55 + slide * 15}%` }]}
            />
          </View>
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: Math.max(insets.bottom, 20) + 12,
              gap: 10,
            }}
          >
            <Animated.View
              entering={
                reduced ? undefined : FadeInDown.duration(650).delay(250)
              }
              style={[styles.features, { marginHorizontal: 32 * x }]}
            >
              {features.map((feature) => (
                <View style={styles.feature} key={feature.title}>
                  <View
                    style={[
                      styles.featureCircle,
                      {
                        width: circleSize,
                        height: circleSize,
                        borderRadius: circleSize / 2,
                      },
                    ]}
                  >
                    <FeatureIcon
                      name={feature.icon}
                      size={circleSize * 0.48}
                      color="#005c53"
                    />
                  </View>
                  <Text
                    style={[
                      styles.featureTitle,
                      {
                        fontSize: 19 * unit,
                        lineHeight: 23 * unit,
                        marginTop: 4 * unit,
                      },
                    ]}
                  >
                    {feature.title}
                  </Text>
                  <Text
                    style={[
                      styles.featureDescription,
                      {
                        fontSize: 15 * unit,
                        lineHeight: 19 * unit,
                        marginTop: 2 * unit,
                      },
                    ]}
                  >
                    {feature.description}
                  </Text>
                </View>
              ))}
            </Animated.View>
            <View
              accessibilityRole="tablist"
              accessibilityLabel="Welcome introduction"
              style={styles.dots}
            >
              {slides.map((item, index) => (
                <Pressable
                  accessibilityRole="tab"
                  accessibilityLabel={`Welcome slide ${index + 1}`}
                  accessibilityState={{ selected: slide === index }}
                  aria-selected={slide === index}
                  key={item.title}
                  onPress={() => setSlide(index)}
                  style={[
                    styles.dotTouch,
                    { height: 26 * unit, width: 40 * unit },
                  ]}
                >
                  <View
                    style={[
                      styles.dot,
                      {
                        height: 10 * unit,
                        width: (slide === index ? 25 : 10) * unit,
                        borderRadius: 6 * unit,
                      },
                      slide === index && styles.dotSelected,
                    ]}
                  />
                </Pressable>
              ))}
            </View>
            <View
              style={{
                marginHorizontal: 36 * x,
              }}
            >
              <WelcomeButton
                primary
                label="Get Started"
                unit={unit}
                onPress={() => navigate("/register")}
              />
            </View>
            <View
              style={{
                marginHorizontal: 36 * x,
                marginTop: 4,
              }}
            >
              <WelcomeButton
                label="Sign In"
                unit={unit}
                onPress={() => navigate("/login")}
              />
            </View>
            <View
              style={[
                styles.divider,
                { marginHorizontal: 122 * x, gap: 16 * unit },
              ]}
            >
              <View style={styles.rule} />
              <Text
                style={[
                  styles.dividerText,
                  { fontSize: 17 * unit, lineHeight: 22 * unit },
                ]}
              >
                or continue with
              </Text>
              <View style={styles.rule} />
            </View>
            <View style={[styles.socialRow, { gap: 40 * x }]}>
              {providers.map((name) => (
                <Pressable
                  key={name}
                  accessibilityRole="button"
                  accessibilityLabel={`Continue with ${name}`}
                  onPress={() => setProvider(name)}
                  style={({ pressed }) => [
                    styles.socialButton,
                    {
                      width: circleSize,
                      height: circleSize,
                      borderRadius: circleSize / 2,
                    },
                    pressed && styles.pressed,
                  ]}
                >
                  <SocialIcon
                    name={name}
                    width={circleSize * 0.48}
                    height={circleSize * 0.52}
                  />
                </Pressable>
              ))}
            </View>
          </View>
        </View>
      </ScrollView>
      <Modal
        visible={provider !== null}
        transparent
        animationType={reduced ? "none" : "fade"}
        onRequestClose={() => setProvider(null)}
      >
        <View style={styles.modalBackdrop}>
          <View accessibilityViewIsModal style={styles.modalCard}>
            <Text accessibilityRole="header" style={styles.modalTitle}>
              Continue with your email
            </Text>
            <Text style={styles.modalBody}>
              {provider} sign-in isn’t available yet. You can create an account
              or sign in securely with your email.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Continue with email"
              onPress={() => {
                setProvider(null);
                navigate("/login");
              }}
              style={styles.modalButton}
            >
              <Text style={styles.modalButtonLabel}>Continue with email</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close sign-in options"
              onPress={() => setProvider(null)}
              style={styles.modalClose}
            >
              <Text style={styles.modalCloseLabel}>Back to welcome</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#006c64" },
  scroll: { flexGrow: 1, alignItems: "center" },
  canvas: {
    width: "100%",
    maxWidth: 600,
    position: "relative",
    overflow: "hidden",
    backgroundColor: "#006c64",
  },
  skip: {
    position: "absolute",
    zIndex: 2,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 8,
  },
  skipLabel: { fontFamily: "PineSans", color: "#fff9ed" },
  brand: { position: "absolute" },
  story: { position: "absolute" },
  headline: { fontFamily: "PineDisplay", color: "#fffbed" },
  highlight: { color: "#e4edb6" },
  description: { fontFamily: "PineSans", color: "#fcf8ec" },
  accentTrack: {
    position: "absolute",
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: "#ffffff30",
  },
  accentFill: { height: "100%", borderRadius: 8, backgroundColor: "#f5f5d8" },
  features: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  feature: { flex: 1, alignItems: "center", minWidth: 0 },
  featureCircle: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff9e7",
  },
  featureTitle: {
    fontFamily: "PineSans",
    fontWeight: "600",
    color: "#fffbea",
    textAlign: "center",
  },
  featureDescription: {
    fontFamily: "PineSans",
    color: "#fffbea",
    textAlign: "center",
  },
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
  },
  dotTouch: { justifyContent: "center", alignItems: "center" },
  dot: { backgroundColor: "#ffffff45" },
  dotSelected: { backgroundColor: "#f7f8ed" },
  button: {
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 22,
    paddingVertical: 10,
  },
  primary: {
    backgroundColor: "#fcf9f2",
    borderWidth: 1,
    borderColor: "#fffbed",
  },
  secondary: {
    borderWidth: 1,
    borderColor: "#fbf6e5",
    backgroundColor: "#006a6210",
  },
  primaryText: { fontFamily: "PineSans", fontWeight: "700", color: "#082e40" },
  secondaryText: { fontFamily: "PineDisplay", color: "#fff8e7" },
  pressed: { opacity: 0.75 },
  divider: { flexDirection: "row", alignItems: "center" },
  rule: { flex: 1, height: 1, backgroundColor: "#fffbe870" },
  dividerText: { fontFamily: "PineSans", color: "#fff9e8" },
  socialRow: {
    flexDirection: "row",
    justifyContent: "center",
  },
  socialButton: {
    backgroundColor: "#fcfbf8",
    alignItems: "center",
    justifyContent: "center",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "#002d28aa",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  modalCard: {
    width: "100%",
    maxWidth: 390,
    borderRadius: 24,
    padding: 26,
    backgroundColor: "#fff",
  },
  modalTitle: {
    fontFamily: "PineDisplay",
    color: "#003f38",
    fontSize: 27,
    lineHeight: 32,
  },
  modalBody: {
    fontFamily: "PineSans",
    color: "#647982",
    fontSize: 14,
    lineHeight: 22,
    marginVertical: 20,
  },
  modalButton: {
    minHeight: 48,
    borderRadius: 24,
    backgroundColor: "#006e64",
    justifyContent: "center",
    alignItems: "center",
    padding: 12,
  },
  modalButtonLabel: {
    fontFamily: "PineSans",
    fontWeight: "600",
    fontSize: 15,
    color: "white",
  },
  modalClose: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 9,
  },
  modalCloseLabel: {
    fontFamily: "PineSans",
    fontWeight: "600",
    fontSize: 15,
    color: "#006d65",
  },
});
