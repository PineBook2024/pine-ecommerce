"use client";
import { useEffect, useSyncExternalStore } from "react";
import type { Book } from "@books/api-client";
import Link from "next/link";
import { BookCard } from "./shelf";
import { ShopIcon } from "./icon";
const key = "pine.recent-books";
const empty = "[]";
function read() {
  try {
    return localStorage.getItem(key) ?? empty;
  } catch {
    return empty;
  }
}
function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("pine:recent-books", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("pine:recent-books", callback);
  };
}
export function TrackBookView({ id }: { id: number }) {
  useEffect(() => {
    try {
      const value = JSON.parse(read());
      const ids = Array.isArray(value)
        ? value.filter((v) => typeof v === "number")
        : [];
      localStorage.setItem(
        key,
        JSON.stringify([id, ...ids.filter((v) => v !== id)].slice(0, 12)),
      );
      window.dispatchEvent(new Event("pine:recent-books"));
    } catch {}
  }, [id]);
  return null;
}
export function RecentlyViewed({ books }: { books: Book[] }) {
  const saved = useSyncExternalStore(subscribe, read, () => empty);
  let ids: number[] = [];
  try {
    const parsed = JSON.parse(saved);
    if (Array.isArray(parsed))
      ids = parsed.filter((v) => typeof v === "number");
  } catch {}
  const recent = ids
    .map((id) => books.find((b) => b.id === id))
    .filter((b): b is Book => !!b)
    .slice(0, 8);
  return recent.length ? (
    <div className="pine-book-row">
      {recent.map((book) => (
        <BookCard key={book.id} book={book} />
      ))}
    </div>
  ) : (
    <div className="pine-recent-empty">
      <ShopIcon name="book" size={31} />
      <div>
        <h3>Your next chapter starts here.</h3>
        <p>The books you explore will be waiting here when you come back.</p>
      </div>
      <Link href="/books">
        Start exploring <ShopIcon name="arrow" size={16} />
      </Link>
    </div>
  );
}
