"use client";
import { useEffect, useRef, useState } from "react";
import * as NavigationMenu from "@animate-ui/react/primitives/radix-ui/navigation-menu";
import Link from "next/link";
import { ShopIcon } from "./icon";
const search = (term: string) => "/books?" + new URLSearchParams({ q: term });
const groups = [
  {
    title: "New & Trending",
    links: [
      ["New This Week", "/#new-this-week"],
      ["New in Fiction", "/books?category=fiction&sort=newest"],
      ["New in Non-Fiction", "/books?category=nonfiction&sort=newest"],
      ["New in Paperback", "/books?format=paperback&sort=newest"],
      ["Trending Now", "/#trending-now"],
      ["Bestsellers", "/#bestsellers"],
      ["Recently Viewed", "/#recently-viewed"],
      ["Explore All Books", "/books"],
    ],
  },
  {
    title: "Featured",
    links: [
      ["Staff Picks", "/#staff-picks"],
      ["Featured Collections", "/#collections"],
      ["Kids' Books", "/books?category=children"],
      ["Poetry", "/books?category=poetry"],
      ["eBooks & Digital Reads", "/books?format=epub"],
      ["Audiobooks", "/books?format=audiobook"],
      ["Hardcover Editions", "/books?format=hardcover"],
      ["Your Wishlist", "/account/wishlist"],
    ],
  },
  {
    title: "Fiction",
    links: [
      ["Shop All Fiction", "/books?category=fiction"],
      ["Romance", search("romance")],
      ["Sci-Fi & Fantasy", search("fantasy")],
      ["Thrillers", search("thriller")],
      ["Mystery & Suspense", search("mystery")],
      ["Historical Fiction", search("historical")],
      ["Literary Fiction", search("literary")],
      ["Classics", search("classic")],
    ],
  },
  {
    title: "Non-Fiction",
    links: [
      ["Shop All Non-Fiction", "/books?category=nonfiction"],
      ["Art & Photography", search("art")],
      ["Biography & Memoirs", search("memoir")],
      ["Business", "/books?category=business"],
      ["Health & Wellness", search("wellness")],
      ["History & Politics", search("history")],
      ["Science & Nature", search("nature")],
      ["Travel", search("travel")],
    ],
  },
];
export function BooksMenu({ onNavigate }: { onNavigate: () => void }) {
  const [value, setValue] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (
        trigger.current?.matches(":hover") &&
        matchMedia("(hover: hover)").matches
      )
        setValue("books");
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  const close = () => {
    setValue("");
    onNavigate();
  };
  return (
    <NavigationMenu.Root
      value={value}
      onValueChange={setValue}
      delayDuration={180}
      className="pine-books-menu"
      style={{ position: "static" }}
      aria-label="Browse books"
    >
      <NavigationMenu.List>
        <NavigationMenu.Item value="books">
          <NavigationMenu.Trigger ref={trigger} data-pine-ui="menu-trigger">
            Books
            <ShopIcon name="chevron" size={12} />
          </NavigationMenu.Trigger>
          <NavigationMenu.Content
            className="pine-books-mega"
            id="pine-books-mega"
            onEscapeKeyDown={(event) => {
              event.preventDefault();
              setValue("");
              trigger.current?.focus();
            }}
          >
            <div className="pine-books-mega-inner pine-container">
              {groups.map((group) => (
                <section key={group.title} aria-label={group.title}>
                  <h2>{group.title}</h2>
                  {group.links.map(([label, href]) => (
                    <NavigationMenu.Link key={label} asChild>
                      <Link href={href} onClick={close}>
                        {label}
                      </Link>
                    </NavigationMenu.Link>
                  ))}
                </section>
              ))}
            </div>
            <div className="pine-books-mega-bottom">
              <div className="pine-container">
                <span>
                  <ShopIcon name="leaf" size={17} /> Independent voices. Stories
                  for every chapter.
                </span>
                <NavigationMenu.Link asChild>
                  <Link href="/books" onClick={close}>
                    Explore the bookshop <ShopIcon name="arrow" size={16} />
                  </Link>
                </NavigationMenu.Link>
              </div>
            </div>
          </NavigationMenu.Content>
        </NavigationMenu.Item>
      </NavigationMenu.List>
    </NavigationMenu.Root>
  );
}
