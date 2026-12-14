import type { Metadata } from "next";
import "./globals.css";
import "@/components/home/home.css";
import "@/components/store-pages/pages.css";
import { api, identity } from "@/lib/session";
import { WishlistProvider } from "@/components/home/wishlist";
import { ToastHost } from "@/components/home/toast";
import "@/components/store-pages/premium-catalog.css";
import { ShopHeader } from "@/components/home/header";
import { ShopFooter } from "@/components/home/footer";
import { StorefrontTheme } from "@/components/home/theme";
import "lenis/dist/lenis.css";
import "@/components/home/footer.css";
import "@/components/store-pages/product-detail.css";
import "@/components/home/books-menu.css";
import "@/components/store-pages/catalog-filters.css";
import { WebsiteMotion } from "@/components/ui/animated";
import "@/components/ui/animated.css";
export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  ),
  title: {
    default: "Pine Book Publishing · Good Books. Brighter Days.",
    template: "%s · Pine Book Publishing",
  },
  description:
    "Discover independent books, thoughtful stories and your next favorite read at Pine Book Publishing.",
  icons: { icon: "/brand/pine-book-logo.webp" },
};
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const me = await identity();
  const wishlist = me
    ? await api<{ data: { id: number }[] }>("wishlist").catch(() => ({
        data: [],
      }))
    : { data: [] };
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <StorefrontTheme>
          <WebsiteMotion>
            <WishlistProvider
              key={me?.user.id ?? "guest"}
              signedIn={!!me}
              initialIds={wishlist.data.map((item) => item.id)}
            >
              <a className="skip" href="#main">
                Skip to content
              </a>
              <ShopHeader name={me?.user.name} />
              <div id="main">{children}</div>
              <ShopFooter email={me?.user.email} />
              <ToastHost />
            </WishlistProvider>
          </WebsiteMotion>
        </StorefrontTheme>
        <noscript>
          <style>
            {
              ".pine-reveal{visibility:visible!important;opacity:1!important;transform:none!important}.pine-animated-text span{opacity:1!important;filter:none!important;transform:none!important}.pine-type-reserve{visibility:visible!important}.pine-type-line{visibility:hidden!important}"
            }
          </style>
        </noscript>
      </body>
    </html>
  );
}
