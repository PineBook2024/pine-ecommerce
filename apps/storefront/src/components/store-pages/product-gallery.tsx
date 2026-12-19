"use client";
import { AnimateButton } from "@/components/ui/animated";
import { useState } from "react";
import Image from "next/image";
import type { Book } from "@books/api-client";
import { ReferenceCover, referenceCovers } from "../home/reference-cover";
import { ShopIcon } from "../home/icon";

export function ProductGallery({ book }: { book: Book }) {
  const [active, setActive] = useState(0);
  const images = [
    ...(book.cover_url
      ? [
          {
            id: 0,
            url: book.cover_url,
            alt_text: book.cover_alt_text ?? "Front cover",
          },
        ]
      : []),
    ...(book.images ?? []),
  ];
  const views = images.length
    ? images.map((image) => image.alt_text || book.title)
    : ["Front cover"];
  const selected = Math.min(active, views.length - 1);
  function artwork(thumbnail = false, index = selected) {
    if (images[index])
      return (
        <div className="pine-uploaded-gallery-image">
          <Image
            src={images[index].url}
            alt={thumbnail ? "" : (images[index].alt_text ?? book.title)}
            width={900}
            height={1000}
            unoptimized
            priority={!thumbnail}
          />
        </div>
      );
    return (
      <div
        role={thumbnail ? undefined : "img"}
        aria-label={thumbnail ? undefined : `${book.title} — ${views[active]}`}
        className={`pine-gallery-scene pine-gallery-view-${active} ${thumbnail ? "is-thumb" : ""}`}
      >
        {(book.cover_url || book.slug !== "the-art-of-beginning-again") && (
          <div className="pine-gallery-book">
            {book.cover_url ? (
              <Image
                src={book.cover_url}
                alt={book.cover_alt_text ?? book.title}
                width={360}
                height={504}
                unoptimized
                priority={!thumbnail}
              />
            ) : referenceCovers[book.slug] ? (
              <ReferenceCover slug={book.slug} title={book.title} />
            ) : (
              <div className="pine-gallery-fallback">
                <ShopIcon name="book" size={35} />
                <strong>{book.title}</strong>
                <span>
                  {book.authors.map((author) => author.name).join(", ")}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }
  return (
    <section
      className="pine-gallery"
      aria-label={`${book.title} image gallery`}
    >
      <div
        className="pine-gallery-thumbnails"
        role="group"
        aria-label="Product images"
      >
        {views.map((view, index) => (
          <AnimateButton
            type="button"
            key={index}
            aria-label={view}
            aria-pressed={index === selected}
            onClick={() => setActive(index)}
          >
            <span className={`pine-gallery-thumb-view thumb-${index}`}>
              {artwork(true, index)}
            </span>
          </AnimateButton>
        ))}
      </div>
      <div className="pine-gallery-main">
        <div className="pine-gallery-stage">
          {artwork()}
          <AnimateButton
            type="button"
            className="pine-gallery-prev"
            hidden={views.length < 2}
            aria-label="Previous product image"
            onClick={() =>
              setActive((value) => (value + views.length - 1) % views.length)
            }
          >
            <ShopIcon name="chevron" size={19} />
          </AnimateButton>
          <AnimateButton
            type="button"
            className="pine-gallery-next"
            hidden={views.length < 2}
            aria-label="Next product image"
            onClick={() => setActive((value) => (value + 1) % views.length)}
          >
            <ShopIcon name="chevron" size={19} />
          </AnimateButton>
        </div>
        <div className="pine-gallery-dots" aria-hidden="true">
          {views.map((view, index) => (
            <span
              key={view}
              className={index === selected ? "is-active" : ""}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
