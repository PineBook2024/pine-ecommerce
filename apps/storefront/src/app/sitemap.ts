import type { MetadataRoute } from "next";
import { api } from "@/lib/session";
import type { Book } from "@books/api-client";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const pages: MetadataRoute.Sitemap = [
    { url: base },
    { url: base + "/books" },
  ];
  try {
    let cursor: number | null = null;
    do {
      const result: { data: Book[]; meta: { next_cursor: number | null } } =
        await api("books?limit=48" + (cursor ? "&cursor=" + cursor : ""));
      pages.push(
        ...result.data.flatMap((b) => [
          { url: base + "/books/" + b.slug },
          ...b.editions.map((e) => ({
            url: base + "/books/" + b.slug + "/editions/" + e.edition_id,
          })),
        ]),
      );
      cursor = result.meta.next_cursor;
    } while (cursor);
  } catch {}
  return pages;
}
