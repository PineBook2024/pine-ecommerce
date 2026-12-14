import Link from "next/link";
import { ShopIcon } from "./icon";
import { Newsletter } from "./newsletter";
const columns = [
  {
    title: "Help & Support",
    links: [
      ["Get Help", "/contact"],
      ["Shipping & Returns", "/policies/terms"],
      ["Help for Authors", "/apply"],
      ["My Orders", "/account/orders"],
      ["My Digital Library", "/account/library"],
      ["Give Us Feedback", "/contact"],
    ],
  },
  {
    title: "Services",
    links: [
      ["Explore Books", "/books"],
      ["New Arrivals", "/#new-this-week"],
      ["Bestsellers", "/#bestsellers"],
      ["Featured Collections", "/#collections"],
      ["Your Wishlist", "/account/wishlist"],
      ["Become an Author", "/apply"],
    ],
  },
  {
    title: "About",
    links: [
      ["Pine Book Publishing", "/"],
      ["Our Bookshop", "/books"],
      ["Contact Us", "/contact"],
      ["Privacy Policy", "/policies/privacy"],
      ["Terms of Use", "/policies/terms"],
      ["Email Preferences", "/account/marketing-preferences"],
    ],
  },
];
export function ShopFooter({ email }: { email?: string }) {
  return (
    <footer className="pine-global-footer">
      <div className="pine-global-footer-inner">
        <div className="pine-global-footer-main">
          <div className="pine-global-footer-intro">
            <div className="pine-footer-invitation">
              <p>
                Discover your next chapter with Pine Book Publishing.
                Independent voices, thoughtful stories, and a world of books to
                explore.
              </p>
              <Link href="/books" className="pine-footer-solid">
                Learn More
              </Link>
            </div>
            <Newsletter email={email} />
          </div>
          {columns.map((column) => (
            <nav
              key={column.title}
              className="pine-global-footer-links"
              aria-label={column.title}
            >
              <h2>{column.title}</h2>
              {column.links.map(([title, href]) => (
                <Link href={href} key={title}>
                  {title}
                </Link>
              ))}
            </nav>
          ))}
        </div>
        <div className="pine-global-footer-bottom">
          <div className="pine-footer-legal">
            <small>
              © {new Date().getFullYear()} Pine Book Publishing. All rights
              reserved.
            </small>
            <Link href="/policies/privacy">Privacy Policy</Link>
            <Link href="/account/marketing-preferences">
              Privacy Preferences
            </Link>
            <Link href="/policies/terms">Terms of Use</Link>
          </div>
          <nav className="pine-footer-contact" aria-label="Stay connected">
            <Link
              href="/contact"
              aria-label="Contact Pine Book Publishing"
              title="Contact us"
            >
              <ShopIcon name="mail" size={20} />
            </Link>
            <Link
              href="/account/wishlist"
              aria-label="Your wishlist"
              title="Wishlist"
            >
              <ShopIcon name="heart" size={20} />
            </Link>
            <Link
              href="/account/orders"
              aria-label="Your account"
              title="Your account"
            >
              <ShopIcon name="user" size={20} />
            </Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
