import Link from "next/link";
import { api } from "@/lib/session";
export async function HomeHighlights() {
  let content: {
    campaigns?: { id: number; headline: string; body: string; href: string }[];
    banners: { id: number; title: string; href: string }[];
    collections: {
      id: number;
      slug: string;
      title: string;
      description: string | null;
    }[];
  };
  try {
    content = (await api<{ data: typeof content }>("home")).data;
  } catch {
    return null;
  }
  if (
    !content.banners.length &&
    !content.collections.length &&
    !content.campaigns?.length
  )
    return null;
  return (
    <section
      aria-label="Featured at the bookstore"
      style={{ margin: "32px 0" }}
    >
      {content.campaigns?.map((c) => (
        <article className="panel" key={"campaign-" + c.id}>
          <span className="eyebrow">Featured offer</span>
          <h3>{c.headline}</h3>
          <p>{c.body}</p>
          <Link href={c.href}>Explore offer</Link>
        </article>
      ))}
      {content.banners.map((banner) => (
        <div key={banner.id} className="notice bar">
          <h3>{banner.title}</h3>
          <Link href={banner.href}>Discover more →</Link>
        </div>
      ))}
      {content.collections.length ? (
        <div className="grid">
          {content.collections.map((collection) => (
            <Link
              className="panel book"
              href={"/collections/" + collection.slug}
              key={collection.id}
            >
              <span className="eyebrow">Curated collection</span>
              <h3>{collection.title}</h3>
              <p className="muted small">{collection.description}</p>
              <span>Explore →</span>
            </Link>
          ))}
        </div>
      ) : null}
    </section>
  );
}
