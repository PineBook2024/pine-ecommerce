import { api } from "@/lib/session";
import { BookGrid } from "@/components/catalog";
import type { Book } from "@books/api-client";
export default async function Page({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const result = await api<{ data: Book[] }>(
    "books?category=" + encodeURIComponent(slug),
  );
  return (
    <main className="container">
      <h1>{slug.replaceAll("-", " ")}</h1>
      <BookGrid books={result.data} />
    </main>
  );
}
