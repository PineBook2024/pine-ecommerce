import { MainNavigation } from "@/components/main-navigation";
import { useEffect } from "react";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { Stack } from "expo-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useAuth } from "@/services/api";
import { queryClient as client } from "@/services/query";
import { useSettingsPreferences } from "@/services/settings-preferences";
import { ActivityIndicator, View, Text, Button, Image } from "react-native";
import displayFont from "../../assets/fonts/DMSerifDisplay-Regular.ttf";
import sansFont from "../../assets/fonts/DMSans.ttf";
import pineLogo from "../../assets/images/pine-book-logo.webp";
void SplashScreen.preventAutoHideAsync().catch(() => undefined);
export default function Layout() {
  const [fontsLoaded, fontError] = useFonts({
    PineDisplay: displayFont,
    PineSans: sansFont,
  });
  const ready = useAuth((s) => s.ready);
  const error = useAuth((s) => s.bootstrapError);
  const restore = useAuth((s) => s.restore);
  useEffect(() => {
    void restore();
    void useSettingsPreferences.getState().restore();
  }, [restore]);
  useEffect(() => {
    if ((fontsLoaded || fontError) && (ready || error)) {
      void SplashScreen.hideAsync().catch(() => undefined);
    }
  }, [fontsLoaded, fontError, ready, error]);
  if (!ready || (!fontsLoaded && !fontError))
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          padding: 24,
          backgroundColor: "#087f78",
        }}
      >
        {error ? (
          <>
            <Text accessibilityRole="alert" style={{ color: "#fff" }}>
              {error}
            </Text>
            <Button
              title="Retry"
              onPress={() => {
                void restore();
              }}
            />
          </>
        ) : (
          <ActivityIndicator
            color="#fff"
            accessibilityLabel="Preparing your bookstore"
          />
        )}
      </View>
    );
  return (
    <QueryClientProvider client={client}>
      <SafeAreaProvider>
        <View style={{ flex: 1 }}>
          <Stack
            screenOptions={{
              headerTitle: () => (
                <View
                  style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
                >
                  <View style={{ width: 28, height: 34, overflow: "hidden" }}>
                    <Image
                      source={pineLogo}
                      style={{ width: 78, height: 34 }}
                      resizeMode="contain"
                    />
                  </View>
                  <Text
                    style={{
                      fontSize: 15,
                      fontWeight: "700",
                      color: "#fff8e9",
                    }}
                  >
                    Pine Book Publishing
                  </Text>
                </View>
              ),
              headerStyle: { backgroundColor: "#182239" },
              headerTintColor: "#fff8e9",
              contentStyle: { backgroundColor: "#faf8f4" },
            }}
          />
        </View>
        <MainNavigation />
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
