"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AdminIcon } from "./icon";
import { BrandLogo } from "../brand-logo";
import { SidebarProvider, SidebarTrigger, useSidebar } from "../ui/sidebar";

const adminGroups = [
  { label: "Dashboard", icon: "home", links: [["Overview", "dashboard"]] },
  {
    label: "Sellers",
    icon: "users",
    links: [
      ["All sellers", "sellers"],
      ["Seller applications", "seller-applications"],
    ],
  },
  {
    label: "Books / Catalog",
    icon: "book",
    links: [
      ["Book catalog", "catalog"],
      ["Categories", "categories"],
      ["Book approvals", "book-approvals"],
      ["Pricing", "pricing"],
    ],
  },
  {
    label: "Orders",
    icon: "cart",
    links: [
      ["All orders", "orders"],
      ["Payments", "payments"],
      ["Refunds", "refunds"],
      ["Checkout exceptions", "checkout-exceptions"],
    ],
  },
  {
    label: "Digital Products",
    icon: "file",
    links: [["Digital catalog", "catalog"]],
  },
  {
    label: "POD Fulfillment",
    icon: "truck",
    links: [
      ["POD orders", "pod-fulfillment"],
      ["Shipments", "shipments"],
      ["Fulfillment exceptions", "fulfillment-exceptions"],
    ],
  },
  {
    label: "Payouts",
    icon: "wallet",
    links: [
      ["Seller payouts", "payouts"],
      ["Payout batches", "payout-batches"],
    ],
  },
  {
    label: "Finance",
    icon: "wallet",
    links: [
      ["Finance overview", "finance"],
      ["Commissions", "commissions"],
      ["Ledger", "ledger"],
      ["Reconciliations", "reconciliations"],
      ["Balance holds", "balance-holds"],
      ["Adjustments", "adjustments"],
      ["Disputes", "disputes"],
      ["Finance exceptions", "finance-exceptions"],
    ],
  },
  {
    label: "Promotions / CMS",
    icon: "megaphone",
    links: [
      ["CMS pages", "cms"],
      ["Banners", "banners"],
      ["Collections", "collections"],
      ["Marketing", "marketing"],
      ["Promotions", "promotions"],
    ],
  },
  {
    label: "Customers",
    icon: "user",
    links: [
      ["Customer accounts", "customers"],
      ["Support tickets", "support"],
    ],
  },
  { label: "Reviews", icon: "star", links: [["Moderate reviews", "reviews"]] },
  { label: "Reports", icon: "chart", links: [["Platform reports", "reports"]] },
  {
    label: "Security",
    icon: "shield",
    links: [
      ["Monitoring", "monitoring"],
      ["Audit logs", "audit-logs"],
      ["Request events", "request-events"],
    ],
  },
  {
    label: "Settings",
    icon: "settings",
    links: [
      ["Platform settings", "settings"],
      ["Commerce settings", "commerce-settings"],
    ],
  },
];

const sellerGroups = [
  { label: "Dashboard", icon: "home", links: [["Overview", "dashboard"]] },
  {
    label: "My Books",
    icon: "book",
    links: [
      ["Book library", "books"],
      ["Editions", "editions"],
      ["Digital files", "files"],
    ],
  },
  {
    label: "Pricing & Promotions",
    icon: "tag",
    links: [["Pricing", "pricing"]],
  },
  { label: "Orders", icon: "cart", links: [["Customer orders", "orders"]] },
  {
    label: "Print on Demand",
    icon: "truck",
    links: [["POD products", "pod-products"]],
  },
  {
    label: "Earnings & Finance",
    icon: "coins",
    links: [
      ["Earnings", "earnings"],
      ["Statements", "statements"],
      ["Disputes", "disputes"],
    ],
  },
  { label: "Payouts", icon: "wallet", links: [["Payout history", "payouts"]] },
  {
    label: "Reports",
    icon: "chart",
    links: [["Sales analytics", "analytics"]],
  },
  {
    label: "Settings",
    icon: "settings",
    links: [["Seller settings", "settings"]],
  },
];
export function AdminShell(props: {
  children: React.ReactNode;
  name: string;
  pendingSellers: number;
  orderCount: number;
  portal?: "admin" | "seller";
  sellerSelector?: React.ReactNode;
}) {
  return (
    <SidebarProvider>
      <AdminShellContent {...props} />
    </SidebarProvider>
  );
}

function AdminShellContent({
  children,
  name,
  pendingSellers,
  orderCount,
  portal = "admin",
  sellerSelector,
}: {
  children: React.ReactNode;
  name: string;
  pendingSellers: number;
  orderCount: number;
  portal?: "admin" | "seller";
  sellerSelector?: React.ReactNode;
}) {
  const path = usePathname();
  const groups = portal === "seller" ? sellerGroups : adminGroups;
  const { open, setOpen } = useSidebar();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);
  const results = groups
    .flatMap((g) => g.links)
    .filter(([label, route]) =>
      (label + " " + route).toLowerCase().includes(search.toLowerCase()),
    );
  return (
    <div
      className={`admin-shell ${portal === "seller" ? "seller-shell" : ""}`}
      data-state={open ? "expanded" : "collapsed"}
      data-collapsible="icon"
    >
      <aside
        id="admin-sidebar"
        className={`admin-sidebar ${mobileOpen ? "is-open" : ""}`}
        aria-label={portal === "seller" ? "Author workspace" : "Administration"}
      >
        <Link
          prefetch={false}
          className="admin-brand"
          href={`/${portal}/dashboard`}
          onClick={() => setMobileOpen(false)}
        >
          <BrandLogo />
          <span>
            PINE BOOK PUBLISHING
            <small>
              {portal === "seller"
                ? "Author & Publisher Studio"
                : "Marketplace Admin"}
            </small>
          </span>
        </Link>
        <nav
          aria-label={portal === "seller" ? "Author modules" : "Admin modules"}
        >
          {groups.map((group, index) => {
            const active =
              group.links.some(
                ([, route]) => path === "/" + portal + "/" + route,
              ) &&
              !(
                group.label === "Digital Products" && path === "/admin/catalog"
              );
            return group.links.length === 1 ? (
              <Link
                prefetch={false}
                key={group.label}
                className={`admin-nav-item ${active ? "active" : ""}`}
                title={group.label}
                aria-label={group.label}
                href={"/" + portal + "/" + group.links[0][1]}
                aria-current={active ? "page" : undefined}
                onClick={() => setMobileOpen(false)}
              >
                <AdminIcon name={group.icon} />
                <span>{group.label}</span>
              </Link>
            ) : (
              <details
                key={group.label}
                className="admin-nav-group"
                open={active || undefined}
              >
                <summary
                  className={`admin-nav-item ${active ? "selected" : ""}`}
                  title={group.label}
                  aria-label={group.label}
                  onClick={(event) => {
                    if (
                      !open &&
                      window.matchMedia("(min-width: 901px)").matches
                    ) {
                      event.preventDefault();
                      setOpen(true);
                      event.currentTarget.parentElement?.setAttribute(
                        "open",
                        "",
                      );
                    }
                  }}
                >
                  <AdminIcon name={group.icon} />
                  <span>{group.label}</span>
                  {group.label === "Sellers" && pendingSellers > 0 ? (
                    <small
                      className="admin-nav-count"
                      title="Pending seller applications"
                    >
                      {pendingSellers}
                    </small>
                  ) : null}
                  {group.label === "Orders" && orderCount > 0 ? (
                    <small
                      className="admin-nav-count orders"
                      title="Total orders"
                    >
                      {orderCount}
                    </small>
                  ) : null}
                  {index === 7 || index === 12 ? (
                    <AdminIcon name="chevron" size={15} />
                  ) : null}
                </summary>
                <div className="admin-subnav">
                  {group.links.map(([label, route]) => (
                    <Link
                      prefetch={false}
                      key={route}
                      href={"/" + portal + "/" + route}
                      aria-current={
                        path === "/" + portal + "/" + route ? "page" : undefined
                      }
                      onClick={() => setMobileOpen(false)}
                    >
                      {label}
                    </Link>
                  ))}
                </div>
              </details>
            );
          })}
        </nav>
        <div className="admin-sidebar-promo">
          <p>
            A bigger
            <br />
            reading world
            <br />
            for everyone.
          </p>
          <AdminIcon name="book" size={43} />
          <span className="admin-promo-caption">
            Stories bring us together.
          </span>
        </div>
      </aside>
      {mobileOpen ? (
        <button
          className="admin-nav-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}
      <div className="admin-body">
        <header className="admin-topbar">
          <SidebarTrigger />
          <button
            type="button"
            className="admin-menu-button admin-icon-button"
            aria-label="Toggle navigation"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(!mobileOpen)}
          >
            <AdminIcon name="menu" />
          </button>
          <div className="admin-search">
            <AdminIcon name="search" size={21} />
            <input
              ref={searchRef}
              aria-label="Search admin modules"
              placeholder="Search books, authors, orders, customers, etc..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setSearch("");
              }}
            />
            <kbd>⌘ K</kbd>
            {search.trim() ? (
              <div className="admin-search-results" aria-label="Search results">
                {results.length ? (
                  results.map(([label, route]) => (
                    <Link
                      prefetch={false}
                      href={"/" + portal + "/" + route}
                      key={label}
                      onClick={() => setSearch("")}
                    >
                      {label}
                      <AdminIcon name="arrow" size={15} />
                    </Link>
                  ))
                ) : (
                  <p>No matching modules.</p>
                )}
                <small>Search navigation and management tools</small>
              </div>
            ) : null}
          </div>
          <div className="admin-topbar-actions">
            <details className="admin-dropdown">
              <summary className="admin-icon-button" aria-label="Notifications">
                <AdminIcon name="bell" size={24} />
              </summary>
              <div>
                <strong>
                  {portal === "seller"
                    ? "Publishing workspace"
                    : "Operations notifications"}
                </strong>
                {portal === "seller" ? (
                  <>
                    <Link prefetch={false} href="/seller/books">
                      Books and submission status
                    </Link>
                    <Link prefetch={false} href="/seller/orders">
                      Customer orders
                    </Link>
                    <Link prefetch={false} href="/seller/earnings">
                      Earnings and statements
                    </Link>
                  </>
                ) : (
                  <>
                    <Link prefetch={false} href="/admin/fulfillment-exceptions">
                      Fulfillment exceptions
                    </Link>
                    <Link prefetch={false} href="/admin/finance-exceptions">
                      Finance exceptions
                    </Link>
                    <Link prefetch={false} href="/admin/support">
                      Customer support
                    </Link>
                  </>
                )}
              </div>
            </details>
            <span className="admin-header-divider" />
            <details className="admin-dropdown admin-account">
              <summary>
                <span className="admin-avatar">
                  {name
                    .split(" ")
                    .map((part) => part[0])
                    .slice(0, 2)
                    .join("")}
                </span>
                <span>
                  <b>{name}</b>
                  <small>
                    {portal === "seller"
                      ? "Author workspace"
                      : "Administration"}
                  </small>
                </span>
                <AdminIcon name="chevron" size={17} />
              </summary>
              <div>
                <Link prefetch={false} href="/security">
                  Account & two-factor security
                </Link>
                <Link prefetch={false} href={`/${portal}/settings`}>
                  Platform settings
                </Link>
                <Link prefetch={false} href="/">
                  Marketplace studio
                </Link>
              </div>
            </details>
          </div>
        </header>
        <main className="admin-main">
          {sellerSelector}
          {path === `/${portal}/dashboard` || path === `/${portal}` ? (
            children
          ) : (
            <div className="admin-workspace">
              <nav className="admin-breadcrumb" aria-label="Breadcrumb">
                <Link prefetch={false} href={`/${portal}/dashboard`}>
                  Dashboard
                </Link>
                <span aria-hidden="true">/</span>
                <span>
                  {groups
                    .flatMap((group) => group.links)
                    .find(([, route]) => path.split("/")[2] === route)?.[0] ??
                    "Administration"}
                </span>
                {path.split("/")[3] ? (
                  <>
                    <span aria-hidden="true">/</span>
                    <span>
                      {path.split("/")[3] === "create"
                        ? "New book"
                        : "Record #" + path.split("/")[3]}
                    </span>
                  </>
                ) : null}
              </nav>
              <div className="admin-workspace-content">{children}</div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
