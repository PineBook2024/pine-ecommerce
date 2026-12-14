import { request, ApiError } from "@books/api-client";
import { create } from "zustand";
import { Platform } from "react-native";
import { tokenStorage, guestCartStorage } from "./storage";
import { queryClient } from "./query";
import { createSessionLifecycle } from "./session-lifecycle";
const base =
  process.env.EXPO_PUBLIC_API_URL ??
  (Platform.OS === "web"
    ? "http://127.0.0.1:8000/api/v1"
    : "http://10.0.2.2:8000/api/v1");
const session = createSessionLifecycle(() => {
  void queryClient.cancelQueries();
  queryClient.clear();
});
let restorePromise: Promise<void> | null = null;
export const useAuth = create<{
  token: string | null;
  sellerId: number | null;
  ready: boolean;
  bootstrapError: string | null;
  setToken: (token: string | null, persist?: boolean) => Promise<void>;
  selectSeller: (id: number) => Promise<void>;
  restore: () => Promise<void>;
}>((set) => ({
  token: null,
  sellerId: null,
  ready: false,
  bootstrapError: null,
  setToken: async (token, persist = true) => {
    session.replace(token);
    set({ token, sellerId: null, ready: true, bootstrapError: null });
    try {
      await tokenStorage.write(persist ? token : null);
    } catch {
      session.replace(null);
      set({ token: null, sellerId: null });
      throw new Error("Secure storage is unavailable. Sign in again.");
    }
  },
  selectSeller: async (id) => {
    await api("seller/context/select", {
      method: "POST",
      body: JSON.stringify({ seller_id: id }),
    });
    session.select(id);
    set({ sellerId: id });
  },
  restore: () => {
    if (restorePromise) return restorePromise;
    restorePromise = (async () => {
      set({ ready: false, bootstrapError: null });
      try {
        const token = await tokenStorage.read();
        if (token)
          await request(base, "auth/me", {
            headers: { Authorization: "Bearer " + token },
          });
        session.replace(token);
        set({ token, sellerId: null, ready: true });
      } catch (error) {
        session.replace(null);
        if (error instanceof ApiError && error.status === 401) {
          await tokenStorage.write(null).catch(() => undefined);
          set({ token: null, sellerId: null, ready: true });
        } else {
          set({
            token: null,
            sellerId: null,
            ready: false,
            bootstrapError:
              "Unable to restore your session. Check your connection and retry.",
          });
        }
      } finally {
        restorePromise = null;
      }
    })();
    return restorePromise;
  },
}));
export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const before = session.snapshot();
  const guest = /^(cart|checkout)([/?]|$)/.test(path)
    ? await guestCartStorage.read()
    : null;
  try {
    const result = await request<T>(base, path, {
      ...options,
      headers: {
        ...(before.token ? { Authorization: "Bearer " + before.token } : {}),
        ...(before.sellerId ? { "X-Seller-ID": String(before.sellerId) } : {}),
        ...(guest ? { "X-Guest-Cart": guest } : {}),
        ...options.headers,
      },
    });
    if (
      typeof result === "object" &&
      result &&
      "guest_token" in result &&
      typeof result.guest_token === "string"
    )
      await guestCartStorage.write(result.guest_token);
    if (path === "cart/merge") await guestCartStorage.write(null);
    if (before.revision !== session.snapshot().revision)
      throw new ApiError(
        409,
        "SESSION_CHANGED",
        "Session changed. Please retry.",
      );
    return result;
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.status === 401 &&
      before.token &&
      session.revoke(before.token)
    ) {
      useAuth.setState({ token: null, sellerId: null, ready: true });
      await tokenStorage.write(null).catch(() => undefined);
    }
    throw error;
  }
}
export const usePreferences = create<{
  territory: "US" | "CA";
  setTerritory: (territory: "US" | "CA") => void;
  currency: "USD" | "CAD";
  setCurrency: (currency: "USD" | "CAD") => void;
}>((set) => ({
  territory: "US",
  setTerritory: (territory) => set({ territory }),
  currency: "USD",
  setCurrency: (currency) => set({ currency }),
}));
