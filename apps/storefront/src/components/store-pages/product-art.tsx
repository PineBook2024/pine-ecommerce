import Image from "next/image";
import type { Book } from "@books/api-client";
import { ReferenceCover, referenceCovers } from "../home/reference-cover";
export function ProductArtwork({ book }: { book: Book }) {
  return (
    <div className="pine-product-art">
      <span className="pine-art-orbit pine-orbit-one" />
      <span className="pine-art-orbit pine-orbit-two" />
      <div className="pine-product-cover">
        {book.cover_url ? (
          <Image
            src={book.cover_url}
            alt={book.cover_alt_text ?? "Cover of " + book.title}
            width={360}
            height={540}
            unoptimized
            priority
          />
        ) : referenceCovers[book.slug] ? (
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
      </div>
      <span className="pine-art-caption">A story worth making time for.</span>
    </div>
  );
}
