import { api } from "@/lib/session";
export default async function Policy({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  let page: { title: string; content: string } | null = null;
  try {
    page = (
      await api<{ data: { title: string; content: string } }>(
        "pages/" + encodeURIComponent(slug),
      )
    ).data;
  } catch {}
  return (
    <main className="container">
      <h1>{page?.title ?? "Policy awaiting publication"}</h1>
      <p style={{ whiteSpace: "pre-line" }}>
        {page?.content ??
          "This development marketplace is not open for live transactions. Approved policy text will be published before launch."}
      </p>
    </main>
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  try {
    const { data } = await api<{
      data: {
        title: string;
        meta_title?: string | null;
        meta_description?: string | null;
      };
    }>("pages/" + encodeURIComponent(slug));
    return {
      title: data.meta_title ?? data.title,
      description: data.meta_description ?? undefined,
    };
  } catch {
    return {
      title: "Page unavailable",
      robots: { index: false, follow: false },
    };
  }
}
