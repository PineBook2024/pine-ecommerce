import Link from "next/link";
import { api, identity } from "@/lib/session";
import { records, type SalesReport } from "@books/api-client";
import { Records } from "@/components/records";
import { AdminIcon } from "@/components/admin/icon";

type Summary = {
  seller: { display_name: string };
  listings: number;
  order_items: number;
};
export async function SellerOverview({
  query,
}: {
  query: Record<string, string | string[] | undefined>;
}) {
  const currency = query.currency === "CAD" ? "CAD" : "USD";
  const to = new Date().toISOString().slice(0, 10),
    from = to.slice(0, 7) + "-01";
  const results = await Promise.allSettled([
    api<{ data: Summary }>("seller/dashboard"),
    api<{ data: SalesReport }>(
      `seller/reporting/sales?currency=${currency}&from=${from}&to=${to}`,
    ),
    api<{ data: unknown }>("seller/books"),
    api<{ data: unknown }>("seller/orders"),
    identity(),
  ]);
  const summary =
    results[0].status === "fulfilled" ? results[0].value.data : null;
  const report =
    results[1].status === "fulfilled" ? results[1].value.data : null;
  const books =
    results[2].status === "fulfilled" ? results[2].value.data : null;
  const orders =
    results[3].status === "fulfilled" ? results[3].value.data : null;
  const me = results[4].status === "fulfilled" ? results[4].value : null;
  const bookRows = records(books);
  const money = (value?: string) =>
    value === undefined
      ? "Unavailable"
      : `${currency} $${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value))}`;
  const stats = [
    {
      label: "Gross Sales",
      value: money(report?.totals.gross),
      note: "Verified captured sales",
      icon: "bars",
    },
    {
      label: "Net Retail",
      value: money(report?.totals.net_retail),
      note: "After recorded refunds",
      icon: "coins",
    },
    {
      label: "My Books",
      value: summary?.listings.toLocaleString() ?? "Unavailable",
      note: "Books in your organization",
      icon: "book",
    },
    {
      label: "Captured Orders",
      value: report?.orders.toLocaleString() ?? "Unavailable",
      note: "In the selected period",
      icon: "cart",
    },
    {
      label: "Units Sold",
      value: report?.units.toLocaleString() ?? "Unavailable",
      note: "In the selected period",
      icon: "trend",
    },
    {
      label: "Refunds",
      value: money(report?.totals.refunds),
      note: "Recorded refund amounts",
      icon: "refund",
    },
    {
      label: "Commission",
      value: money(report?.totals.commission),
      note: "Recorded platform commission",
      icon: "wallet",
    },
  ];
  return (
    <div className="admin-overview seller-overview">
      <section className="admin-hero seller-hero">
        <div>
          <span className="seller-hero-kicker">YOUR AUTHOR WORKSPACE</span>
          <h1>Welcome back, {me?.user.name.split(" ")[0] ?? "Author"}!</h1>
          <p>
            Your stories, your readers, your next chapter. All in one place.
          </p>
        </div>
        <form className="seller-currency-form">
          <label>
            Report currency
            <select
              name="currency"
              defaultValue={currency}
              aria-label="Dashboard currency"
            >
              <option>USD</option>
              <option>CAD</option>
            </select>
          </label>
          <button>Update</button>
        </form>
      </section>
      {results.slice(0, 4).some((r) => r.status === "rejected") && (
        <p role="alert" className="admin-inline-notice">
          Some dashboard data is temporarily unavailable. Refresh to try again.
        </p>
      )}
      <div className="seller-overview-heading">
        <div>
          <h2>Your publishing overview</h2>
          <p>
            {summary?.seller.display_name ?? "Your organization"} · {from} to{" "}
            {to}
          </p>
        </div>
        <Link prefetch={false} className="button" href="/seller/books/create">
          <AdminIcon name="plus" size={18} />
          Add New Book
        </Link>
      </div>
      <div className="admin-stat-grid">
        {stats.map((s, i) => (
          <article key={s.label} className={`admin-stat admin-stat-${i}`}>
            <div className="admin-stat-label">
              <span className="admin-stat-icon">
                <AdminIcon name={s.icon} />
              </span>
              {s.label}
            </div>
            <div className="admin-stat-value">{s.value}</div>
            <span className="admin-stat-note">{s.note}</span>
          </article>
        ))}
      </div>
      <div className="seller-overview-grid">
        <section className="admin-card seller-sales-panel">
          <div className="admin-card-heading">
            <h2>Sales &amp; Orders Overview</h2>
            <Link prefetch={false} href="/seller/analytics">
              View report <AdminIcon name="arrow" size={14} />
            </Link>
          </div>
          <p className="seller-period-note">
            Verified sales · {currency} · {from} to {to}
          </p>
          {report ? (
            <SellerSalesChart report={report} />
          ) : (
            <p className="muted">Sales report is temporarily unavailable.</p>
          )}
        </section>
        <section className="admin-card seller-quick-panel">
          <div className="admin-card-heading">
            <h2>Quick Actions</h2>
          </div>
          <div className="admin-quick-actions">
            {[
              ["Add New Book", "/seller/books/create", "plus"],
              ["Manage My Books", "/seller/books", "book"],
              ["Edit Prices & Promotions", "/seller/pricing", "tag"],
              ["View Earnings", "/seller/earnings", "wallet"],
              ["Sales Analytics", "/seller/analytics", "chart"],
            ].map(([label, href, icon]) => (
              <Link prefetch={false} key={href} href={href}>
                <AdminIcon name={icon} size={18} />
                {label}
              </Link>
            ))}
          </div>
        </section>
        <section className="admin-card seller-books-panel">
          <div className="admin-card-heading">
            <h2>My Book Library</h2>
            <Link prefetch={false} href="/seller/books">
              View all <AdminIcon name="arrow" size={14} />
            </Link>
          </div>
          <Records
            value={bookRows
              .slice(0, 5)
              .map((r) => ({
                id: r.id,
                title: r.title,
                status: r.status,
                submitted_at: r.submitted_at,
              }))}
            linkPrefix="/seller/books/"
          />
        </section>
        <section className="admin-card seller-orders-panel">
          <div className="admin-card-heading">
            <h2>Recent Order Activity</h2>
            <Link prefetch={false} href="/seller/orders">
              View all <AdminIcon name="arrow" size={14} />
            </Link>
          </div>
          <Records
            value={records(orders).slice(0, 5)}
            linkField="order_id"
            linkPrefix="/seller/orders/"
          />
        </section>
        <section className="admin-card seller-guide-panel">
          <div className="admin-card-heading">
            <h2>Your Next Chapter</h2>
          </div>
          <div className="seller-guide-items">
            {[
              [
                "book",
                "Prepare your next release",
                "Add book details, formats and secure files.",
                "/seller/books",
              ],
              [
                "tag",
                "Keep your prices current",
                "Manage USD and CAD pricing and submit changes for review.",
                "/seller/pricing",
              ],
              [
                "shield",
                "Protect your account",
                "Manage your password and two-factor authentication.",
                "/security",
              ],
            ].map(([icon, title, description, href]) => (
              <Link prefetch={false} href={href} key={href}>
                <span className="sales-icon">
                  <AdminIcon name={icon} />
                </span>
                <div>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
                <AdminIcon name="arrow" size={17} />
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function SellerSalesChart({ report }: { report: SalesReport }) {
  const rows = report.daily;
  const max = Math.max(1, ...rows.map((r) => r.gross_minor));
  const points = rows.map((r, i) => [
    45 + (i / Math.max(1, rows.length - 1)) * 630,
    190 - (r.gross_minor / max) * 150,
  ]);
  const path = points
    .map(([x, y], i) => (i ? "L" : "M") + x + "," + y)
    .join(" ");
  return (
    <div className="seller-sales-chart">
      <div className="seller-chart-legend">
        <i />
        Gross Sales <span>{report.currency}</span>
      </div>
      <svg
        viewBox="0 0 720 230"
        role="img"
        aria-label={"Verified gross sales in " + report.currency}
      >
        {[0, 1, 2, 3].map((i) => (
          <g key={i}>
            <line
              x1="45"
              x2="675"
              y1={40 + i * 50}
              y2={40 + i * 50}
              stroke="#e7efeb"
            />
            <text x="0" y={44 + i * 50} fontSize="11" fill="#647982">
              {((max * (3 - i)) / 3 / 100).toFixed(0)}
            </text>
          </g>
        ))}
        {rows.length > 0 ? (
          <>
            <path
              d={path + " L675,190 L45,190 Z"}
              fill="#ddf2ec"
              opacity=".65"
            />
            <path d={path} fill="none" stroke="#137c6d" strokeWidth="3" />
            {points.map(([cx, cy], i) => (
              <circle key={i} cx={cx} cy={cy} r="4" fill="#137c6d">
                <title>
                  {rows[i].label +
                    ": " +
                    report.currency +
                    " " +
                    (rows[i].gross_minor / 100).toFixed(2)}
                </title>
              </circle>
            ))}
          </>
        ) : (
          <text
            x="360"
            y="120"
            textAnchor="middle"
            fill="#81929f"
            fontSize="13"
          >
            No captured sales in this period
          </text>
        )}
        <text x="45" y="220" fill="#647982" fontSize="11">
          {report.from}
        </text>
        <text x="675" y="220" textAnchor="end" fill="#647982" fontSize="11">
          {report.to}
        </text>
      </svg>
    </div>
  );
}
