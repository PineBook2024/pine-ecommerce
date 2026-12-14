"use client";
import { AnimateButton, AnimateInput } from "@/components/ui/animated";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { ShopIcon } from "./icon";
import { ThemeToggle } from "./theme";
import { CartDrawer } from "./cart-drawer";
import { BooksMenu } from "./books-menu";
export function ShopHeader({ name }: { name?: string }) {
  const [menu, setMenu] = useState(false),
    [count, setCount] = useState(0);
  const path = usePathname();
  useEffect(() => {
    let current = true;
    const load = () => {
      void fetch("/api/cart?currency=USD&market=US")
        .then((r) => (r.ok ? r.json() : null))
        .then((r) => {
          if (current && r) {
            const items = r.data?.items ?? r.data?.lines ?? [];
            setCount(
              items.reduce(
                (sum: number, item: { quantity?: number }) =>
                  sum + (item.quantity ?? 1),
                0,
              ),
            );
          }
        })
        .catch(() => {});
    };
    load();
    window.addEventListener("pine:cart-updated", load);
    return () => {
      current = false;
      window.removeEventListener("pine:cart-updated", load);
    };
  }, [path]);
  return (
    <>
      <div className="pine-announcement">
        <span>
          <ShopIcon name="truck" size={14} />
          Stories for every chapter
        </span>
        <span>
          <ShopIcon name="gift" size={14} />
          Thoughtful finds, beautifully chosen
        </span>
        <span>
          <ShopIcon name="sun" size={14} />A more thoughtful world, one book at
          a time
        </span>
        <span>
          <ShopIcon name="leaf" size={14} />
          Independent voices. Endless possibilities.
        </span>
      </div>
      <header className="pine-site-header">
        <div className="pine-header-main pine-container">
          <AnimateButton
            className="pine-mobile-menu"
            aria-label="Toggle shop navigation"
            aria-expanded={menu}
            aria-controls="pine-shop-nav"
            onClick={() => setMenu((v) => !v)}
          >
            <ShopIcon name="menu" />
          </AnimateButton>
          <Link
            href="/"
            className="pine-brand"
            aria-label="Pine Book Publishing home"
          >
            <span className="pine-logo-mark">
              <Image
                src="/brand/pine-book-logo.webp"
                alt=""
                width={240}
                height={105}
                priority
              />
            </span>
            <span>
              <strong>Pine Book Publishing</strong>
              <small>Good Books. Brighter Days.</small>
            </span>
          </Link>
          <form
            method="get"
            action="/books"
            role="search"
            className="pine-search"
          >
            <ShopIcon name="search" size={18} />
            <AnimateInput
              name="q"
              type="search"
              aria-label="Search books, authors and more"
              placeholder="Search books, authors, gifts and more..."
              maxLength={200}
            />
            <AnimateButton aria-label="Search the bookshop">
              <ShopIcon name="search" size={17} />
            </AnimateButton>
          </form>
          <nav className="pine-account-nav" aria-label="Your bookstore">
            <ThemeToggle />
            <Link href={name ? "/account" : "/login"}>
              <ShopIcon name="user" size={20} />
              <span>{name ? name.split(" ")[0] : "Account"}</span>
            </Link>
            <Link href="/account/wishlist">
              <ShopIcon name="heart" size={21} />
              <span>Wishlist</span>
            </Link>
            <CartDrawer count={count} />
          </nav>
        </div>
        <nav
          className={`pine-shop-nav ${menu ? "is-open" : ""}`}
          aria-label="Shop categories"
          id="pine-shop-nav"
        >
          <BooksMenu onNavigate={() => setMenu(false)} />
          {[
            ["New Arrivals", "/#new-this-week"],
            ["Bestsellers", "/#bestsellers"],
            ["More Browsing", "/#collections"],
            ["Kids", "/#kids-books"],
            ["Gifts", "/books?q=gift"],
            ["Stationery", "/books?q=journal"],
            ["Lifestyle", "/#brighter-living"],
            ["Home & Living", "/#everyday-moments"],
            ["Sale", "/books"],
          ].map(([label, href]) => (
            <Link
              className={label === "Sale" ? "pine-sale-link" : ""}
              key={label}
              href={href}
              onClick={() => setMenu(false)}
            >
              {label}
              {[
                "More Browsing",
                "Kids",
                "Gifts",
                "Stationery",
                "Lifestyle",
              ].includes(label) && <ShopIcon name="chevron" size={11} />}
            </Link>
          ))}
        </nav>
      </header>
    </>
  );
}
