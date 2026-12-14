import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { create } from "zustand";

export type Appearance = "light" | "dark" | "system";
type Preferences = { appearance: Appearance; badges: boolean };
const key = "pine_device_preferences_v1";
let restoration: Promise<void> | undefined;
export const useSettingsPreferences = create<
  Preferences & {
    hydrated: boolean;
    restore: () => Promise<void>;
    save: (patch: Partial<Preferences>) => Promise<void>;
  }
>((set, get) => ({
  appearance: "light",
  badges: true,
  hydrated: false,
  restore: () =>
    (restoration ??= (async () => {
      try {
        const raw =
          Platform.OS === "web"
            ? localStorage.getItem(key)
            : await SecureStore.getItemAsync(key);
        const value = raw ? JSON.parse(raw) : {};
        set({
          appearance: ["light", "dark", "system"].includes(value.appearance)
            ? value.appearance
            : "light",
          badges: typeof value.badges === "boolean" ? value.badges : true,
        });
      } catch {
        /* Keep usable defaults if device storage cannot be read. */
      } finally {
        set({ hydrated: true });
      }
    })()),
  save: async (patch) => {
    const value = {
      appearance: patch.appearance ?? get().appearance,
      badges: patch.badges ?? get().badges,
    };
    const raw = JSON.stringify(value);
    if (Platform.OS === "web") localStorage.setItem(key, raw);
    else await SecureStore.setItemAsync(key, raw);
    set(value);
  },
}));
