import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
export const tokenStorage = {
  read: () =>
    Platform.OS === "web"
      ? Promise.resolve(null)
      : SecureStore.getItemAsync("books_token"),
  write: async (token: string | null) => {
    if (Platform.OS === "web") return;
    if (token) await SecureStore.setItemAsync("books_token", token);
    else await SecureStore.deleteItemAsync("books_token");
  },
};

export const guestCartStorage = {
  read: () =>
    Platform.OS === "web"
      ? Promise.resolve(
          typeof sessionStorage !== "undefined"
            ? sessionStorage.getItem("books_guest_cart")
            : null,
        )
      : SecureStore.getItemAsync("books_guest_cart"),
  write: async (value: string | null) => {
    if (Platform.OS === "web") {
      if (typeof sessionStorage !== "undefined") {
        if (value) sessionStorage.setItem("books_guest_cart", value);
        else sessionStorage.removeItem("books_guest_cart");
      }
      return;
    }
    if (value) await SecureStore.setItemAsync("books_guest_cart", value);
    else await SecureStore.deleteItemAsync("books_guest_cart");
  },
};
