import type { Metadata } from "next";
import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import "./globals.css";
import "@/components/admin/admin.css";
import "@/components/admin/workspace.css";
import "@/components/seller/seller.css";
import "@/components/pine-book-auth.css";
export const metadata: Metadata = {
  title: {
    default: "Pine Book Publishing · Studio",
    template: "%s · Pine Book Publishing",
  },
  icons: { icon: "/brand/pine-book-logo.webp" },
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <header>
          <div className="nav">
            <Link className="brand" href="/">
              <BrandLogo />
              Pine Book Publishing
            </Link>
            <nav>
              <Link href="/seller/dashboard">Seller studio</Link>
              <Link href="/admin/dashboard">Administration</Link>
              <Link href="/security">Security</Link>
            </nav>
          </div>
        </header>
        <div id="main">{children}</div>
      </body>
    </html>
  );
}
