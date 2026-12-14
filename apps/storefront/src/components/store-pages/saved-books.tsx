"use client";
import Link from "next/link";
import { useWishlist, WishlistHeart } from "@/components/home/wishlist";
import {
  ReferenceCover,
  referenceCovers,
} from "@/components/home/reference-cover";
import { ShopIcon } from "@/components/home/icon";
import styles from "./account-extras.module.css";
export function SavedBooks({
  books,
}: {
  books: { id: number; title: string; slug: string }[];
}) {
  const wishlist = useWishlist();
  const visible = books.filter(
    (book) => !wishlist || wishlist.saved.includes(book.id),
  );
  return (
    <>
      <div className={styles.sectionTitle}>
        <h2>Saved for your next chapter</h2>
        <span>
          {visible.length} {visible.length === 1 ? "book" : "books"}
        </span>
      </div>
      {visible.length ? (
        <div className={styles.wishlistGrid}>
          {visible.map((book) => (
            <article key={book.id} className={styles.savedBook}>
              <WishlistHeart id={book.id} title={book.title} />
              <Link
                className={styles.cover}
                href={`/books/${book.slug}`}
                aria-label={`View ${book.title}`}
              >
                {referenceCovers[book.slug] ? (
                  <ReferenceCover slug={book.slug} title={book.title} />
                ) : (
                  <div className={styles.fallbackCover}>
                    <small>PINE BOOK PUBLISHING</small>
                    <ShopIcon name="book" size={42} />
                    <strong>{book.title}</strong>
                  </div>
                )}
              </Link>
              <h3>
                <Link href={`/books/${book.slug}`}>{book.title}</Link>
              </h3>
              <p>Waiting on your reading list</p>
              <Link className={styles.bookLink} href={`/books/${book.slug}`}>
                Explore this book <ShopIcon name="arrow" size={16} />
              </Link>
            </article>
          ))}
        </div>
      ) : (
        <div className={styles.empty}>
          <ShopIcon name="heart" size={40} />
          <h2>Make room for your favourites</h2>
          <p>Tap the heart on a book to save it here for another day.</p>
          <Link href="/books">
            Discover your next read <ShopIcon name="arrow" size={16} />
          </Link>
        </div>
      )}
    </>
  );
}
