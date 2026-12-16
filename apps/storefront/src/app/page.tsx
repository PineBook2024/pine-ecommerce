import { AnimateLink } from "@/components/ui/animated";
import Image from "next/image";
import Link from "next/link";
import { api } from "@/lib/session";
import type { Book } from "@books/api-client";
import { Shelf } from "@/components/home/shelf";
import { ShopIcon } from "@/components/home/icon";
import { AnimatedHeading, Reveal } from "@/components/home/animation";
import { RecentlyViewed } from "@/components/home/recently-viewed";
import { LandingExperience } from "@/components/home/experience";
import { HeroSlider } from "@/components/home/hero-slider";
import {
  HomeHighlights,
  type HomeHighlightsContent,
} from "@/components/home-highlights";
const categories = [
  ["Books", "Stories to get lost in", "book", "/books"],
  ["Bestsellers", "Your next favorite read", "star", "/#bestsellers"],
  ["Kids", "Big adventures for little readers", "sun", "/#kids-books"],
  ["Gifts", "Thoughtful finds for book lovers", "gift", "/books?q=gift"],
  ["Stationery", "Ideas begin with a page", "book", "/books?q=journal"],
  ["Lifestyle", "A little everyday inspiration", "leaf", "/#brighter-living"],
  ["Sale", "Find your next great read", "tag", "/books"],
] as const;
export default async function Home() {
  const results = await Promise.allSettled([
    api<{ data: Book[] }>("books?limit=48&sort=newest"),
    api<{ data: Book[] }>("books?category=children&limit=8"),
    api<{ data: HomeHighlightsContent }>("home"),
  ]);
  const books = results[0].status === "fulfilled" ? results[0].value.data : [];
  const kids = results[1].status === "fulfilled" ? results[1].value.data : [];
  const homeContent =
    results[2].status === "fulfilled" ? results[2].value.data : null;
  const collections = homeContent?.collections ?? [];
  const curated = await Promise.allSettled(
    ["bestsellers", "staff-picks", "trending"].map(async (slug) => {
      const collection = collections.find((c) => c.slug === slug);
      if (!collection) return [];
      return (
        await api<{ data: { books: Book[] } }>("collections/" + collection.slug)
      ).data.books;
    }),
  );
  const selection = (i: number, offset: number) =>
    curated[i].status === "fulfilled" && curated[i].value.length
      ? curated[i].value
      : [...books.slice(offset), ...books.slice(0, offset)];
  return (
    <main className="pine-home">
      <LandingExperience />
      <HeroSlider />
      <HomeHighlights content={homeContent} />
      <div
        className="pine-container pine-category-strip"
        aria-label="Browse the bookshop"
      >
        {categories.map(([title, description, icon, href], i) => (
          <Link
            href={href}
            key={title}
            className={`pine-category pine-category-${i}`}
          >
            <span className="pine-category-art">
              <Image
                src={
                  i === 2
                    ? "/home/little-readers.webp"
                    : i === 4
                      ? "/home/study-nook.webp"
                      : "/home/reading-room.webp"
                }
                alt=""
                width={110}
                height={90}
              />
              <ShopIcon name={icon} size={25} />
            </span>
            <span>
              <strong>{title}</strong>
              <small>{description}</small>
              {i === 6 && (
                <b>
                  Shop Now <ShopIcon name="arrow" size={12} />
                </b>
              )}
            </span>
          </Link>
        ))}
      </div>
      {results[0].status === "rejected" && (
        <p className="pine-container pine-catalog-error" role="status">
          Our catalog is temporarily unavailable. Please try again shortly.
        </p>
      )}
      <Shelf
        id="new-this-week"
        title="New This Week"
        description="Fresh stories, new ideas, and must-read titles."
        books={books}
        action="Shop New This Week"
        secondary="See All New Arrivals"
        href="/books?sort=newest"
      />
      <EditorialBanner
        id="brighter-living"
        image="/brand/CTA-img.jpg"
        eyebrow="MAKE ROOM FOR THE LITTLE THINGS"
        title="Curated for Brighter Living"
        description="Thoughtful gifts, cozy home finds, and everyday inspiration for a more meaningful life."
        action="Shop Lifestyle"
        href="/books?q=living"
      />
      <Shelf
        id="bestsellers"
        title="Bestsellers"
        description="Find the story you’ll want to tell everyone about."
        books={selection(0, 1)}
        action="Shop Bestsellers"
        secondary="Browse Popular Reads"
        href="/books"
      />
      <EditorialBanner
        id="collections"
        image="/brand/CTA-img-2.jpg"
        eyebrow="A LITTLE SOMETHING FOR EVERY CHAPTER"
        title="Explore Our Featured Collections"
        description="From beautiful editions to thoughtful reading essentials, find more ways to bring good books into everyday life."
        action="Explore Collections"
        href={collections[0] ? "/collections/" + collections[0].slug : "/books"}
        className="pine-collections-banner"
      />
      {collections.length > 0 && (
        <div className="pine-container pine-curated-links">
          {collections.map((c) => (
            <Link href={"/collections/" + c.slug} key={c.id}>
              <ShopIcon name="book" size={18} />
              {c.title}
              <ShopIcon name="arrow" size={15} />
            </Link>
          ))}
        </div>
      )}
      <Shelf
        id="staff-picks"
        title="Staff Picks"
        description="A little inspiration for your next chapter."
        books={selection(1, 2)}
        action="Explore Staff Picks"
        secondary="See Editor Favorites"
        href="/books"
      />
      <Shelf
        id="kids-books"
        title="Kids’ Books"
        description="For curious minds, big imaginations, and little readers."
        books={kids}
        action="Shop Kids’ Books"
        secondary="Discover Little Readers"
        href="/books?category=children"
      />
      <EditorialBanner
        id="little-readers"
        image="/brand/CTA-img-3.jpg"
        eyebrow="BIG ADVENTURES START SMALL"
        title="Little Readers, Brighter Tomorrows"
        description="Inspire a lifelong love of reading with stories, gifts, and cozy essentials for every age."
        action="Shop Kids’ Favorites"
        href="/books?category=children"
      />
      <Shelf
        id="recently-viewed"
        title="Recently Viewed"
        description="Pick up where you left off."
        books={[]}
        action="Continue Shopping"
        secondary="Read It Again"
        href="/books"
      >
        <RecentlyViewed books={books} />
      </Shelf>
      <Shelf
        id="trending-now"
        title="Trending Now"
        description="Discover stories worth making time for."
        books={selection(2, 3)}
        action="Shop Trending Now"
        secondary="See What’s Popular"
        href="/books"
      />
      <EditorialBanner
        id="everyday-moments"
        image="/brand/CTA-img-4.jpg"
        title="Turn Everyday Moments into Brighter Days"
        description="Good books. Small comforts. A little time for you."
        action="Shop Home & Living"
        href="/books?q=home"
        className="pine-everyday-banner"
      />
      <div className="pine-trust-strip pine-container" id="our-story">
        {[
          ["book", "Independent Voices", "Stories with something to say"],
          ["gift", "Thoughtfully Curated", "Discover your next chapter"],
          ["shield", "Your Reading, Your Way", "Print, eBooks and audiobooks"],
          [
            "heart",
            "A Community of Readers",
            "A brighter world, one book at a time",
          ],
        ].map(([icon, title, text]) => (
          <div key={title}>
            <ShopIcon name={icon} size={28} />
            <span>
              <strong>{title}</strong>
              <small>{text}</small>
            </span>
          </div>
        ))}
      </div>
    </main>
  );
}
function EditorialBanner({
  id,
  image,
  title,
  eyebrow,
  description,
  action,
  href,
  className = "",
}: {
  id: string;
  image: string;
  title: string;
  eyebrow?: string;
  description: string;
  action: string;
  href: string;
  className?: string;
}) {
  return (
    <Reveal image>
      <section className={`pine-editorial-banner ${className}`} id={id}>
        <Image
          src={image}
          alt=""
          fill
          sizes="100vw"
          className="pine-banner-image"
        />
        <div className="pine-hero-shade" />
        <div className="pine-container pine-editorial-content">
          {eyebrow && <span className="pine-eyebrow">{eyebrow}</span>}
          <h2 className="pine-sr-only">{title}</h2>
          <AnimatedHeading text={title} className="pine-editorial-title" />
          <p>{description}</p>
          <AnimateLink href={href} className="pine-button pine-button-gold">
            {action}
            <ShopIcon name="arrow" size={17} />
          </AnimateLink>
        </div>
      </section>
    </Reveal>
  );
}
