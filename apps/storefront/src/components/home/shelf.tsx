import { AnimateLink } from "@/components/ui/animated";
import { CardImages } from "./card-images";
import Link from "next/link";
import type { Book } from "@books/api-client";
import { formatMoney } from "@books/validation";
import { QuickAdd } from "./quick-add";
import { ShopIcon } from "./icon";
import { Reveal } from "./animation";
import { WishlistHeart } from "./wishlist";
import { ReferenceCover, referenceCovers } from "./reference-cover";
export function Shelf({
  id,
  title,
  description,
  books,
  action,
  secondary,
  href = "/books",
  note,
  children,
}: {
  id: string;
  title: string;
  description: string;
  books: Book[];
  action: string;
  secondary?: string;
  href?: string;
  note?: string;
  children?: React.ReactNode;
}) {
  return (
    <section
      className="pine-shelf pine-container"
      id={id}
      aria-labelledby={id + "-title"}
    >
      <div className="pine-shelf-heading">
        <div>
          <h2 id={id + "-title"}>{title}</h2>
          <p>{description}</p>
        </div>
        <div className="pine-shelf-actions">
          <AnimateLink href={href} className="pine-button pine-button-gold">
            {action}
            <ShopIcon name="arrow" size={15} />
          </AnimateLink>
          {secondary && (
            <AnimateLink
              href={href}
              className="pine-button pine-button-outline"
            >
              {secondary}
            </AnimateLink>
          )}
        </div>
        <Link href={href} className="pine-view-all">
          View All <ShopIcon name="arrow" size={13} />
        </Link>
      </div>
      {note && <p className="pine-selection-note">{note}</p>}
      {children ??
        (books.length ? (
          <Reveal>
            <div className="pine-book-row">
              {books.slice(0, 8).map((book) => (
                <BookCard key={book.id} book={book} />
              ))}
            </div>
          </Reveal>
        ) : (
          <div className="pine-shelf-empty">
            <ShopIcon name="book" size={38} />
            <div>
              <h3>A new chapter is on its way.</h3>
              <p>
                Our editors are gathering stories for this collection. Explore
                the bookshop in the meantime.
              </p>
            </div>
            <Link href="/books">
              Explore books <ShopIcon name="arrow" size={16} />
            </Link>
          </div>
        ))}
    </section>
  );
}
export function BookCard({
  book,
  territory,
  heading = false,
}: {
  book: Book;
  territory?: "US" | "CA";
  heading?: boolean;
}) {
  const edition =
    book.editions.find((e) => e.amount !== null) ?? book.editions[0];
  const amount = edition?.pricing?.display_price ?? edition?.amount;
  const compareAt = edition?.pricing?.compare_at_price;
  const country = territory ?? edition?.pricing?.market ?? "US";
  const href =
    "/books/" +
    book.slug +
    (country === "CA" || edition?.currency === "CAD"
      ? "?" +
        new URLSearchParams({
          territory: country,
          currency: edition?.currency ?? "USD",
        })
      : "");
  const primaryUrl = book.cover_url ?? book.images?.[0]?.url;
  const secondaryUrl = book.images?.find(
    (image) => image.url !== primaryUrl,
  )?.url;
  const rating = book.reviews?.length
    ? book.reviews.reduce((sum, r) => sum + r.stars, 0) / book.reviews.length
    : null;
  return (
    <article className="pine-book-card">
      <WishlistHeart id={book.id} title={book.title} />
      <Link
        className="pine-cover-link"
        href={href}
        aria-label={"View " + book.title}
      >
        <CardImages
          key={`${primaryUrl}-${secondaryUrl}`}
          primary={
            primaryUrl
              ? { url: primaryUrl, alt: book.cover_alt_text ?? book.title }
              : undefined
          }
          secondary={secondaryUrl}
        >
          {referenceCovers[book.slug] ? (
            <ReferenceCover slug={book.slug} title={book.title} />
          ) : (
            <div className={`pine-designed-cover pine-cover-${book.id % 6}`}>
              <span className="pine-cover-imprint">PINE BOOK PUBLISHING</span>
              <div className="pine-cover-art" aria-hidden="true">
                <i />
                <i />
                <i />
              </div>
              <strong>{book.title}</strong>
              <span>{book.authors.map((a) => a.name).join(", ")}</span>
            </div>
          )}
        </CardImages>
      </Link>
      {heading ? (
        <h3 className="pine-card-title-heading">
          <Link className="pine-book-title" href={href}>
            {book.title}
          </Link>
        </h3>
      ) : (
        <Link className="pine-book-title" href={href}>
          {book.title}
        </Link>
      )}
      <p className="pine-book-author">
        {book.authors.map((a) => a.name).join(", ") || "Independent author"}
      </p>
      <p className="pine-edition-label">
        {edition?.edition_format.toUpperCase() ?? "BOOK"}
      </p>
      {rating !== null ? (
        <div
          className="pine-book-rating"
          aria-label={`${rating.toFixed(1)} out of 5 stars`}
        >
          {Array.from({ length: 5 }, (_, i) => (
            <ShopIcon
              name="star"
              size={11}
              key={i}
              fill={i < Math.round(rating) ? "currentColor" : "none"}
            />
          ))}
          <span>({book.reviews!.length})</span>
        </div>
      ) : null}
      <p className="pine-book-price">
        {amount != null
          ? formatMoney(amount, edition.currency)
          : "Price unavailable"}
        {amount != null &&
          compareAt != null &&
          Number(compareAt) > Number(amount) && (
            <del className="pine-old-price">
              {formatMoney(compareAt, edition.currency)}
            </del>
          )}
      </p>
      <QuickAdd title={book.title} edition={edition} />
    </article>
  );
}
