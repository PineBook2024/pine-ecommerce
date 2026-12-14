import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import Animated, {
  FadeInDown,
  useReducedMotion,
} from "react-native-reanimated";
import type { Book } from "@books/api-client";
import { api, usePreferences } from "@/services/api";
import { HomeIcon } from "./icon";

type Actions = {
  busy: Set<number>;
  cart: (book: Book) => void;
};
const Context = createContext<Actions | null>(null);

export function ProductActionsProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const market = usePreferences((s) => s.territory);
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const pending = useRef(new Set<number>());
  const [busy, setBusy] = useState(new Set<number>());
  const [notice, setNotice] = useState<{
    text: string;
    error: boolean;
    id: number;
  } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(timer);
  }, [notice]);
  async function act(book: Book) {
    if (pending.current.has(book.id)) return;
    pending.current.add(book.id);
    setBusy(new Set(pending.current));
    try {
      const edition = book.editions.find(
        (item) => (item.pricing?.display_price ?? item.amount) != null,
      );
      if (!edition) throw new Error("This book has no available price.");
      await api("cart/items", {
        method: "POST",
        body: JSON.stringify({
          sku_id: edition.sku_id,
          quantity: 1,
          currency: edition.currency,
          market,
        }),
      });
      await client.invalidateQueries({ queryKey: ["commerce-cart"] });
      setNotice({
        text: "Added to your cart.",
        error: false,
        id: Date.now(),
      });
    } catch (error) {
      setNotice({
        text: error instanceof Error ? error.message : "Please try again.",
        error: true,
        id: Date.now(),
      });
    } finally {
      pending.current.delete(book.id);
      setBusy(new Set(pending.current));
    }
  }
  return (
    <Context.Provider
      value={{
        busy,
        cart: (book) => void act(book),
      }}
    >
      <View style={{ flex: 1 }}>
        {children}
        {notice ? (
          <Animated.View
            key={notice.id}
            entering={reduced ? undefined : FadeInDown.duration(220)}
            accessibilityRole="alert"
            style={[
              s.toast,
              { top: Math.max(insets.top, 12) + 8 },
              notice.error && s.error,
            ]}
          >
            <HomeIcon
              name={notice.error ? "close" : "check"}
              size={19}
              color={notice.error ? "#a33c35" : "#00675c"}
            />
            <Text style={s.message}>{notice.text}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss notification"
              onPress={() => setNotice(null)}
              style={s.dismiss}
            >
              <HomeIcon name="close" size={17} />
            </Pressable>
          </Animated.View>
        ) : null}
      </View>
    </Context.Provider>
  );
}

export function ProductActions({
  book,
  inline = false,
}: {
  book: Book;
  inline?: boolean;
}) {
  const actions = useContext(Context);
  if (!actions) return null;
  const busy = actions.busy.has(book.id);
  const priced = book.editions.some(
    (edition) => (edition.pricing?.display_price ?? edition.amount) != null,
  );
  return (
    <View style={[s.row, inline && s.inline]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Add ${book.title} to cart`}
        disabled={busy || !priced}
        onPress={() => actions.cart(book)}
        style={({ pressed }) => [
          s.target,
          { opacity: pressed || !priced ? 0.45 : 1 },
        ]}
      >
        <View style={s.plus}>
          {busy ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <HomeIcon name={inline ? "bag" : "plus"} size={16} color="#fff" />
          )}
        </View>
      </Pressable>
    </View>
  );
}
const s = StyleSheet.create({
  inline: { position: "relative", top: undefined, right: undefined },
  row: {
    position: "absolute",
    top: 0,
    right: 0,
    zIndex: 2,
    flexDirection: "column",
  },
  target: {
    width: 36,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  plus: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#007d70",
    alignItems: "center",
    justifyContent: "center",
  },
  toast: {
    position: "absolute",
    zIndex: 50,
    left: 16,
    right: 16,
    maxWidth: 480,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingLeft: 14,
    paddingRight: 5,
    minHeight: 52,
    backgroundColor: "#effaf4",
    borderWidth: 1,
    borderColor: "#b3dbca",
    borderRadius: 15,
    boxShadow: "0px 5px 18px #002f3526",
  },
  error: { backgroundColor: "#fff2ef", borderColor: "#ebc2bb" },
  message: {
    flex: 1,
    fontFamily: "PineSans",
    fontSize: 13,
    lineHeight: 18,
    color: "#143e42",
    paddingVertical: 10,
  },
  dismiss: {
    width: 40,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
});
