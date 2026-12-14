import Link from "next/link";
import { Review } from "@/components/review";
import { ReviewTrigger } from "@/components/review-trigger";
import { ProductGallery } from "@/components/store-pages/product-gallery";
import { BookCard } from "@/components/home/shelf";
import { ShopIcon } from "@/components/home/icon";
import { api } from "@/lib/session";
import type { Book } from "@books/api-client";
import { Purchase } from "@/components/purchase";
import { notFound } from "next/navigation";
import { TrackBookView } from "@/components/home/recently-viewed";
async function book(slug: string, market: Record<string, string> = {}) {
  try {
    return (
      await api<{ data: Book }>(
        "books/" +
          encodeURIComponent(slug) +
          "?" +
          new URLSearchParams({
            territory: market.territory === "CA" ? "CA" : "US",
            currency: market.currency === "CAD" ? "CAD" : "USD",
          }),
      )
    ).data;
  } catch {
    return notFound();
  }
}
export async function generateMetadata({
  params,
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
  params: Promise<{ slug: string }>;
}) {
  const market = await searchParams;
  const b = await book((await params).slug, market);
  return {
    title: b.title,
    description: b.synopsis.slice(0, 160),
    alternates: {
      canonical:
        "/books/" + b.slug + (market.territory === "CA" ? "?territory=CA" : ""),
    },
  };
}
export default async function Detail({
  params,
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
  params: Promise<{ slug: string }>;
}) {
  const market = await searchParams;
  const b = await book((await params).slug, market);
  const related = await api<{ data: Book[] }>(
    "books?limit=8&currency=" +
      (market.currency === "CAD" ? "CAD" : "USD") +
      "&territory=" +
      (market.territory === "CA" ? "CA" : "US"),
  )
    .then((result) =>
      result.data.filter((item) => item.id !== b.id).slice(0, 4),
    )
    .catch(() => []);
  const reviews = b.reviews ?? [];
  const rating = reviews.length
    ? reviews.reduce((sum, review) => sum + review.stars, 0) / reviews.length
    : null;
  const data = {
    "@context": "https://schema.org",
    "@type": "Book",
    name: b.title,
    description: b.synopsis,
    inLanguage: b.language,
    author: b.authors.map((a) => ({ "@type": "Person", name: a.name })),
    offers: b.editions
      .filter((e) => e.amount !== null)
      .map((e) => ({
        "@type": "Offer",
        price: e.amount,
        priceCurrency: e.currency,
        availability: "https://schema.org/InStock",
      })),
  };
  return (
    <main className="pine-store-page pine-product-page pine-detail-page">
      <TrackBookView id={b.id} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(data).replaceAll("<", "\\u003c"),
        }}
      />
      <div className="pine-detail-container">
        <nav className="pine-breadcrumb" aria-label="Breadcrumb">
          <Link href="/">Home</Link>
          <span>/</span>
          <Link href="/books">The Bookshop</Link>
          <span>/</span>
          <span>{b.title}</span>
        </nav>
        <div className="pine-detail-top">
          <ProductGallery book={b} />
          <section className="pine-product-main">
            <span className="pine-page-eyebrow">YOUR NEXT DISCOVERY</span>
            <h1>{b.title}</h1>
            <p className="pine-product-author">
              By{" "}
              {b.authors.map((author, index) => (
                <span key={author.id}>
                  {index > 0 ? ", " : ""}
                  <Link href={"/authors/" + author.slug}>{author.name}</Link>
                </span>
              ))}
            </p>
            {rating !== null ? (
              <a className="pine-detail-rating" href="#reader-reviews">
                <span>
                  {Array.from({ length: 5 }, (_, index) => (
                    <ShopIcon
                      name="star"
                      key={index}
                      size={15}
                      fill={
                        index < Math.round(rating) ? "currentColor" : "none"
                      }
                    />
                  ))}
                </span>
                <strong>{rating.toFixed(1)}</strong>
                <small>
                  {reviews.length} {reviews.length === 1 ? "review" : "reviews"}
                </small>
              </a>
            ) : (
              <a className="pine-detail-first-review" href="#reader-reviews">
                Be the first to share your reading experience
              </a>
            )}
            <p className="pine-product-intro">
              Make a little room for a new perspective. Choose your edition and
              settle into your next chapter.
            </p>
            <div className="pine-detail-benefits">
              <span>
                <ShopIcon name="book" size={23} />
                <small>
                  A story worth
                  <br />
                  making time for
                </small>
              </span>
              <span>
                <ShopIcon name="leaf" size={23} />
                <small>
                  Thoughtfully
                  <br />
                  independent
                </small>
              </span>
              <span>
                <ShopIcon name="gift" size={23} />
                <small>
                  A meaningful
                  <br />
                  gift for book lovers
                </small>
              </span>
            </div>
            <Purchase editions={b.editions} bookId={b.id} />
          </section>
        </div>
      </div>
      <section className="pine-detail-about" aria-labelledby="pine-about-title">
        <div className="pine-detail-container">
          <div className="pine-detail-about-copy">
            <span className="pine-page-eyebrow">ABOUT THIS BOOK</span>
            <h2 id="pine-about-title">
              {b.subtitle ?? (
                <>
                  A new perspective
                  <br />
                  is always within reach.
                </>
              )}
            </h2>
            <p style={{ whiteSpace: "pre-line" }}>{b.synopsis}</p>
            <dl className="pine-book-facts">
              <div>
                <dt>Language</dt>
                <dd>{b.language?.toUpperCase() ?? "Not specified"}</dd>
              </div>
              <div>
                <dt>Available editions</dt>
                <dd>
                  {b.editions
                    .map((edition) => edition.edition_format.toUpperCase())
                    .join(", ") || "Coming soon"}
                </dd>
              </div>
              <div>
                <dt>Bookshop</dt>
                <dd>Pine Book Publishing</dd>
              </div>
            </dl>
            <div id="edition-information" className="pine-detail-edition-links">
              {b.editions.map((edition) => (
                <Link
                  key={edition.sku_id}
                  href={
                    "/books/" +
                    b.slug +
                    "/editions/" +
                    edition.edition_id +
                    "?" +
                    new URLSearchParams({
                      currency: market.currency === "CAD" ? "CAD" : "USD",
                      territory: market.territory === "CA" ? "CA" : "US",
                    })
                  }
                >
                  {edition.edition_format.toUpperCase()} edition details{" "}
                  <ShopIcon name="arrow" size={13} />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>
      <div className="pine-detail-container">
        <section id="reader-reviews" className="pine-detail-reviews">
          <div className="pine-review-summary">
            <h2>Reader Reviews</h2>
            <p>
              Reviews are available to verified purchasers and are moderated
              before publication.
            </p>
            {rating !== null ? (
              <>
                <strong className="pine-review-average">
                  {rating.toFixed(1)} <small>out of 5</small>
                </strong>
                <p>
                  Based on {reviews.length}{" "}
                  {reviews.length === 1 ? "review" : "reviews"}
                </p>
              </>
            ) : (
              <p>No published reviews yet.</p>
            )}
            <ReviewTrigger>
              <Review bookId={b.id} />
            </ReviewTrigger>
          </div>
          <div className="pine-reader-cards">
            {reviews.length ? (
              reviews.slice(0, 3).map((review, index) => (
                <article key={index}>
                  <div className="pine-reader-stars">
                    {Array.from({ length: 5 }, (_, star) => (
                      <ShopIcon
                        name="star"
                        size={13}
                        key={star}
                        fill={star < review.stars ? "currentColor" : "none"}
                      />
                    ))}
                    <time>
                      {new Date(review.created_at).toLocaleDateString("en-US", {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </time>
                  </div>
                  <h3>A reader&apos;s perspective</h3>
                  <p>{review.review}</p>
                  <span>Reader review</span>
                </article>
              ))
            ) : (
              <div className="pine-no-reviews">
                <ShopIcon name="book" size={30} />
                <h3>Your next chapter could inspire someone.</h3>
                <p>
                  Share your thoughts after reading. Published reviews will
                  appear here.
                </p>
              </div>
            )}
          </div>
        </section>
        {related.length ? (
          <section className="pine-related-books">
            <div>
              <h2>You might also like</h2>
              <Link href="/books">
                More books like this <ShopIcon name="arrow" size={16} />
              </Link>
            </div>
            <div className="pine-related-row">
              {related.map((item) => (
                <BookCard
                  key={item.id}
                  book={item}
                  territory={market.territory === "CA" ? "CA" : "US"}
                />
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </main>
  );
}
