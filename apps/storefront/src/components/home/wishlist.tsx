"use client";
import { AnimateTooltip } from "@/components/ui/animated";
import {
  IconButton,
  IconButtonParticles,
} from "@animate-ui/react/primitives/buttons/icon";
import {
  createContext,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { request } from "@books/api-client";
import { ShopIcon } from "./icon";
import { notify } from "./toast";

const WishlistContext = createContext<{
  signedIn: boolean;
  saved: number[];
  pending: number[];
  toggle: (id: number) => Promise<void>;
} | null>(null);

export function WishlistProvider({
  children,
  signedIn,
  initialIds,
}: {
  children: ReactNode;
  signedIn: boolean;
  initialIds: number[];
}) {
  const [saved, setSaved] = useState(initialIds);
  const [pending, setPending] = useState<number[]>([]);
  const inFlight = useRef(new Set<number>());
  async function toggle(id: number) {
    if (inFlight.current.has(id)) return;
    inFlight.current.add(id);
    const exists = saved.includes(id);
    setPending((ids) => [...ids, id]);
    try {
      await request(
        "/api",
        exists ? `wishlist/items/${id}` : "wishlist/items",
        {
          method: exists ? "DELETE" : "POST",
          ...(exists ? {} : { body: JSON.stringify({ book_id: id }) }),
        },
      );
      setSaved((ids) =>
        exists ? ids.filter((value) => value !== id) : [...ids, id],
      );
    } finally {
      inFlight.current.delete(id);
      setPending((ids) => ids.filter((value) => value !== id));
    }
  }
  return (
    <WishlistContext.Provider value={{ signedIn, saved, pending, toggle }}>
      {children}
    </WishlistContext.Provider>
  );
}

export function useWishlist() {
  return useContext(WishlistContext);
}
export function WishlistHeart({ id, title }: { id: number; title: string }) {
  const wishlist = useContext(WishlistContext);
  const saved = wishlist?.saved.includes(id) ?? false;
  return (
    <>
      <AnimateTooltip
        text={saved ? "Remove from wishlist" : "Save to wishlist"}
      >
        <IconButton
          className="pine-wishlist-heart"
          style={{ position: "absolute" }}
          type="button"
          aria-label={`${saved ? "Remove" : "Save"} ${title} ${saved ? "from" : "to"} wishlist`}
          aria-pressed={saved}
          disabled={wishlist?.pending.includes(id)}
          onClick={async () => {
            if (!wishlist?.signedIn) {
              notify({
                message: "Sign in to save your favorites.",
                kind: "info",
                action: { label: "Sign in", href: "/login" },
              });
              return;
            }
            try {
              await wishlist.toggle(id);
              notify({
                message: saved
                  ? `${title} removed from your wishlist.`
                  : `${title} saved to your wishlist.`,
                kind: "success",
              });
            } catch (error) {
              notify({
                message:
                  error instanceof Error
                    ? error.message
                    : "Unable to update wishlist. Please try again.",
                kind: "error",
              });
            }
          }}
        >
          <ShopIcon
            name="heart"
            size={19}
            fill={saved ? "currentColor" : "none"}
          />
          {saved && (
            <IconButtonParticles
              className="pine-wishlist-particles"
              count={6}
              radius={25}
            />
          )}
        </IconButton>
      </AnimateTooltip>
    </>
  );
}
