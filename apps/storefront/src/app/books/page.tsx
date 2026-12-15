import { AnimateLink } from "@/components/ui/animated";
import { AnimateInput } from "@/components/ui/animated";
import { api } from "@/lib/session";
import { BookGrid } from "@/components/catalog";
import { CatalogFilters } from "@/components/catalog-filters";
import type { Book } from "@books/api-client";
import Link from "next/link";
import { ShopIcon } from "@/components/home/icon";
export const metadata = { title: "Explore books" };
export default async function Books({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const p = await searchParams;
  const query = new URLSearchParams();
  for (const key of [
    "q",
    "category",
    "currency",
    "sort",
    "cursor",
    "format",
    "territory",
    "language",
    "author",
  ])
    if (p[key]) query.set(key, p[key]);
  const result = await api<{
    data: Book[];
    meta: { next_cursor: number | null };
  }>("books?" + query);
  const categories = await api<{ data: { slug: string; name: string }[] }>(
    "categories",
  );
  return (
    <main className="pine-store-page pine-catalog-page pine-container">
      <section className="pine-catalog-hero">
        <span className="pine-page-eyebrow">STORIES FOR EVERY CHAPTER</span>
        <h1>Find your next chapter.</h1>
        <p>
          Get lost in a good book. Discover independent voices, fresh
          perspectives, and stories that stay with you long after the last page.
        </p>
        <AnimateLink
          href="#bookshop-results"
          className="pine-button pine-button-gold"
        >
          Explore Books <ShopIcon name="arrow" size={16} />
        </AnimateLink>
      </section>
      <nav className="pine-breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span>›</span>
        <span>The Bookshop</span>
      </nav>
      <div className="pine-catalog-layout">
        <CatalogFilters values={p} categories={categories.data} />
        <section className="pine-catalog-results" id="bookshop-results">
          <div className="pine-results-heading">
            <p>
              <strong>{result.data.length}</strong>{" "}
              {p.q ? `results for “${p.q}”` : "books to discover"}
            </p>
            <div
              className="pine-catalog-view"
              role="group"
              aria-label="Book layout"
            >
              <label title="Grid view">
                <AnimateInput
                  type="radio"
                  name="catalog-view"
                  id="pine-grid-view"
                  defaultChecked
                  aria-label="Grid view"
                />
                <span>▦</span>
              </label>
              <label title="List view">
                <AnimateInput
                  type="radio"
                  name="catalog-view"
                  id="pine-list-view"
                  aria-label="List view"
                />
                <span>☷</span>
              </label>
            </div>
            <span>
              <ShopIcon name="book" size={16} />
              {p.currency === "CAD" ? "CAD $" : "USD $"} |{" "}
              {p.territory === "CA" ? "Canada" : "United States"}
            </span>
          </div>
          <BookGrid
            books={result.data}
            territory={p.territory === "CA" ? "CA" : "US"}
          />
          {/* <p className="pine-catalog-quote">
            Books turn
            <br /> ordinary moments
            <br /> into extraordinary
            <br /> places.
            <span />
          </p> */}
          {result.meta.next_cursor ? (
            <p>
              <Link
                className="button secondary"
                href={
                  "/books?" +
                  new URLSearchParams({
                    ...p,
                    cursor: String(result.meta.next_cursor),
                  })
                }
              >
                More books →
              </Link>
            </p>
          ) : null}
        </section>
      </div>
    </main>
  );
}
