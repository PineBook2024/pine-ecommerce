import { api } from "@/lib/session";
import { BookGrid } from "@/components/catalog";
import type { Book } from "@books/api-client";
export default async function Page({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const result = await api<{
    data: {
      profile?: { name: string; bio: string };
      collection?: { title: string; description: string };
      books: Book[];
    };
  }>("collections/" + encodeURIComponent(slug));
  return (
    <main className="container">
      <h1>{result.data.profile?.name ?? result.data.collection?.title}</h1>
      <p>{result.data.profile?.bio ?? result.data.collection?.description}</p>
      <BookGrid books={result.data.books} />
    </main>
  );
}
