import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, usePathname } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HomeIcon } from "@/features/home/icon";

export function MainNavigation() {
  const path = usePathname();
  const insets = useSafeAreaInsets();
  if (path === "/") return null;
  const active = path.includes("/library")
    ? "Library"
    : path.startsWith("/account") || path.startsWith("/seller")
      ? "Profile"
      : /\/shop\/(cart|checkout)/.test(path)
        ? "Bag"
        : /\/shop\/(search|books|categories)/.test(path)
          ? "Explore"
          : "Home";
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel="Main navigation"
      style={[s.nav, { paddingBottom: Math.max(insets.bottom, 8) }]}
    >
      {(
        [
          ["Home", "home", "/shop"],
          ["Explore", "search", "/shop/search"],
          ["Bag", "bag", "/shop/cart"],
          ["Library", "book", "/shop/library"],
          ["Profile", "user", "/account"],
        ] as const
      ).map(([label, icon, href]) => (
        <Pressable
          key={label}
          accessibilityRole="tab"
          accessibilityLabel={label}
          accessibilityState={{ selected: active === label }}
          aria-selected={active === label}
          onPress={() => {
            if (path !== href) router.navigate(href);
          }}
          style={s.item}
        >
          <HomeIcon
            name={icon}
            size={24}
            color={active === label ? "#008377" : "#6d878d"}
          />
          <Text style={[s.label, active === label && s.active]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}
const s = StyleSheet.create({
  nav: {
    flexDirection: "row",
    backgroundColor: "#fff",
    borderTopWidth: 1,
    borderTopColor: "#e2ece7",
    paddingTop: 8,
  },
  item: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  label: { fontFamily: "PineSans", fontSize: 10, color: "#6d878d" },
  active: { color: "#008377", fontWeight: "700" },
});
