import { DisplayPricing } from "@/features/pricing/display";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Book } from "@books/api-client";
import { api } from "@/lib/session";
import { Purchase } from "@/components/purchase";
async function read(
  slug: string,
  id: string,
  territory = "US",
  currency = "USD",
) {
  try {
    const result = await api<{ data: Book }>(
      "books/" +
        encodeURIComponent(slug) +
        "?territory=" +
        territory +
        "&currency=" +
        currency,
    );
    const edition = result.data.editions.find(
      (e) => e.edition_id === Number(id),
    );
    if (!edition) notFound();
    return { book: result.data, edition };
  } catch {
    notFound();
  }
}
export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<Record<string, string>>;
}) {
  const { slug, id } = await params;
  const market = await searchParams;
  const territory = market.territory === "CA" ? "CA" : "US";
  const { book, edition } = await read(
    slug,
    id,
    territory,
    market.currency === "CAD" ? "CAD" : "USD",
  );
  return {
    title: book.title + " - " + edition.edition_format,
    description: book.synopsis.slice(0, 160),
    alternates: {
      canonical:
        "/books/" +
        slug +
        "/editions/" +
        id +
        (territory === "CA" ? "?territory=CA" : ""),
    },
  };
}
export default async function Edition({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<Record<string, string>>;
}) {
  const { slug, id } = await params;
  const market = await searchParams;
  const territory = market.territory === "CA" ? "CA" : "US";
  const { book, edition } = await read(slug, id, territory);
  return (
    <main className="container">
      <Link
        href={"/books/" + slug + (territory === "CA" ? "?territory=CA" : "")}
      >
        All editions
      </Link>
      <h1>{book.title}</h1>
      <h2>{edition.edition_format.toUpperCase()}</h2>
      <p>{book.synopsis}</p>
      <p>
        {edition.edition_label}{" "}
        {edition.isbn ? "ISBN " + edition.isbn : "ISBN not supplied"}
      </p>
      <dl>
        {Object.entries(edition.format_metadata ?? {})
          .filter(([key]) => key !== "pod_eligibility")
          .map(([key, value]) => (
            <div key={key}>
              <dt>{key.replaceAll("_", " ")}</dt>
              <dd>{String(value)}</dd>
            </div>
          ))}
      </dl>
      {edition?.pricing ? (
        <DisplayPricing
          key={String(edition.sku_id) + edition.currency}
          initial={edition.pricing}
        />
      ) : null}
      <Purchase editions={[edition]} bookId={book.id} />
    </main>
  );
}
