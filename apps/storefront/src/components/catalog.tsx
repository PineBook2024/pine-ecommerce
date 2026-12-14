import { AnimateLink } from "@/components/ui/animated";
import type { Book } from "@books/api-client";
import { BookCard } from "./home/shelf";
import { ShopIcon } from "./home/icon";
export function BookGrid({
  books,
  territory = "US",
}: {
  books: Book[];
  territory?: "US" | "CA";
}) {
  return books.length ? (
    <div className="pine-catalog-grid">
      {books.map((book) => (
        <BookCard key={book.id} book={book} territory={territory} heading />
      ))}
    </div>
  ) : (
    <div className="pine-catalog-empty">
      <ShopIcon name="book" size={44} />
      <h3>A new shelf is taking shape.</h3>
      <p>
        No published books match your search. Try another title or category.
      </p>
      <AnimateLink className="pine-button pine-button-outline" href="/books">
        Explore all books
      </AnimateLink>
    </div>
  );
}
