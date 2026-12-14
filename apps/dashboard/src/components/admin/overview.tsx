import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import Link from "next/link";
import { api, identity } from "@/lib/session";
import { ApiError, records, type RecordData } from "@books/api-client";
import { AdminIcon } from "./icon";
import { MiniBars, RevenueChart, type ChartPoint } from "./chart";

type Report = {
  orders: number;
  totals: Record<string, string>;
  daily: ChartPoint[];
  sellers: unknown[];
};
type Summary = {
  orders: number;
  gross: string;
  pending_sellers: number;
  pending_listings: number;
  pod_exceptions: number;
  active_sellers: number;
  active_editions: number;
  conversion_rate: number | null;
  fulfillment_failure_rate: number | null;
};
type Balance = {
  pending_amount: string;
  held_amount: string;
  available_amount: string;
  in_transit_amount: string;
  debt_amount: string;
};
type Result<T> = { data: T | null; error: string | null };
type Query = Record<string, string | string[] | undefined>;
const text = (value: unknown, fallback = "—") =>
  typeof value === "string" || typeof value === "number"
    ? String(value)
    : fallback;
const date = (value: unknown) =>
  typeof value === "string" && !Number.isNaN(Date.parse(value))
    ? new Date(value).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      })
    : "—";
function nested(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function rows(value: unknown): RecordData[] {
  return value ? records(value) : [];
}
function Status({ value }: { value: unknown }) {
  const label = text(value, "pending");
  return (
    <span
      className={`admin-status ${/approved|paid|succeeded|published|closed|completed|balanced|delivered/.test(label) ? "good" : /fail|reject|blocked|open|requested/.test(label) ? "bad" : /review|processing|submitted|scheduled/.test(label) ? "info" : "pending"}`}
    >
      {label.replaceAll("_", " ")}
    </span>
  );
}
function Card({
  title,
  href,
  className = "",
  children,
  action = "View all",
}: {
  title: string;
  href?: string;
  className?: string;
  children: React.ReactNode;
  action?: string;
}) {
  return (
    <section className={`admin-card ${className}`}>
      <div className="admin-card-heading">
        <h2>{title}</h2>
        {href ? (
          <Link prefetch={false} href={href}>
            {action}
            <AdminIcon name="arrow" size={13} />
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}
function Empty({
  result,
  columns,
}: {
  result: Result<unknown>;
  columns: number;
}) {
  return (
    <TableRow>
      <TableCell colSpan={columns} className="admin-empty">
        {result.error ?? "No records to display yet."}
      </TableCell>
    </TableRow>
  );
}
function Delta({ current, previous }: { current?: number; previous?: number }) {
  if (current === undefined || previous === undefined || previous === 0)
    return (
      <span className="admin-stat-note">
        {previous === 0 && current
          ? "No prior-period sales"
          : "vs. previous period"}
      </span>
    );
  const change = ((current - previous) / previous) * 100;
  return (
    <span className={`admin-delta ${change < 0 ? "negative" : ""}`}>
      {change < 0 ? "↓" : "↑"} {Math.abs(change).toFixed(1)}%
    </span>
  );
}

export async function AdminOverview({ query }: { query: Query }) {
  const me = await identity();
  const today = new Date().toISOString().slice(0, 10);
  const start = today.slice(0, 8) + "01";
  const validDate = (value: unknown): value is string =>
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
  let from = validDate(query.from) ? query.from : start;
  let to = validDate(query.to) ? query.to : today;
  const invalidRange =
    to < from || (Date.parse(to) - Date.parse(from)) / 86400000 > 366;
  if (invalidRange) {
    from = start;
    to = today;
  }
  const currency = query.currency === "CAD" ? "CAD" : "USD";
  const filters = new URLSearchParams({ from, to, currency });
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  const priorTo = new Date(Date.parse(from) - 86400000)
    .toISOString()
    .slice(0, 10);
  const priorFrom = new Date(Date.parse(from) - days * 86400000)
    .toISOString()
    .slice(0, 10);
  async function load<T>(
    path: string,
    permission = "operations.read",
  ): Promise<Result<T>> {
    if (!me?.permissions.includes(permission))
      return { data: null, error: "Your role does not have access." };
    try {
      return { data: (await api<{ data: T }>(path)).data, error: null };
    } catch (error) {
      return {
        data: null,
        error:
          error instanceof ApiError && error.status === 403
            ? "Additional permission required."
            : "Unable to load. Open this module to retry.",
      };
    }
  }
  const [
    summary,
    report,
    previous,
    applications,
    submissions,
    orders,
    support,
    finances,
    reconciliations,
    content,
    audit,
  ] = await Promise.all([
    load<Summary>("admin/dashboard?" + filters),
    load<Report>("admin/reporting/sales?" + filters, "reports.read"),
    load<Report>(
      "admin/reporting/sales?" +
        new URLSearchParams({ from: priorFrom, to: priorTo, currency }),
      "reports.read",
    ),
    load<unknown>(
      "admin/seller-applications?status=pending&per_page=5",
      "sellers.review",
    ),
    load<unknown>("admin/book-submissions?per_page=5", "catalog.review"),
    load<unknown>("admin/orders?currency=" + currency, "orders.read"),
    load<unknown>("admin/support", "support.manage"),
    load<{ currencies: Balance[] }>(
      "admin/finance/overview?currency=" + currency,
      "finance.manage",
    ),
    load<unknown>(
      "admin/reconciliations?currency=" + currency,
      "finance.manage",
    ),
    load<unknown>("admin/content/pages", "cms.manage"),
    load<unknown>("admin/operations/audit", "security.read"),
  ]);
  const money = (amount: unknown) =>
    typeof amount === "string" || typeof amount === "number"
      ? new Intl.NumberFormat("en-US", {
          style: "currency",
          currency,
          maximumFractionDigits: 2,
        }).format(Number(amount))
      : "—";
  const chart = report.data?.daily ?? [];
  const spark = chart.slice(-14).map((row) => row.gross_minor);
  const current = report.data?.totals;
  const prior = previous.data?.totals;
  const balance = finances.data?.currencies[0];
  const applicationRows = rows(applications.data).slice(0, 5);
  const submissionRows = rows(submissions.data).slice(0, 5);
  const orderRows = rows(orders.data).slice(0, 5);
  const supportRows = rows(support.data).slice(0, 4);
  const cmsRows = rows(content.data).slice(0, 4);
  const auditRows = rows(audit.data).slice(0, 4);
  const stats = [
    {
      label: "Gross Sales",
      icon: "bars",
      value: money(current?.gross ?? summary.data?.gross),
      note: "vs. previous period",
      current: current ? Number(current.gross) : undefined,
      previous: prior ? Number(prior.gross) : undefined,
      href: "reports",
    },
    {
      label: "Marketplace Revenue",
      icon: "coins",
      value: money(current?.commission),
      note: "recorded commission",
      current: current ? Number(current.commission) : undefined,
      previous: prior ? Number(prior.commission) : undefined,
      href: "finance",
    },
    {
      label: "Active Sellers",
      icon: "user",
      value: summary.data?.active_sellers.toLocaleString() ?? "—",
      note: "approved seller organizations",
      href: "sellers",
    },
    {
      label: "Active Editions",
      icon: "book",
      value: summary.data?.active_editions.toLocaleString() ?? "—",
      note: "approved, active catalog editions",
      href: "book-approvals",
    },
    {
      label: "Conversion Rate",
      icon: "trend",
      value:
        summary.data?.conversion_rate != null
          ? summary.data.conversion_rate.toFixed(1) + "%"
          : "—",
      note: "captured / started checkouts",
      href: "orders",
    },
    {
      label: "Fulfillment Failures",
      icon: "warning",
      value:
        summary.data?.fulfillment_failure_rate != null
          ? summary.data.fulfillment_failure_rate.toFixed(1) + "%"
          : "—",
      note: "blocked or failed / all POD orders",
      href: "fulfillment-exceptions",
    },
    {
      label: "Payout Exposure",
      icon: "wallet",
      value: balance
        ? money(
            (
              Number(balance.pending_amount) +
              Number(balance.held_amount) +
              Number(balance.available_amount) +
              Number(balance.in_transit_amount)
            ).toFixed(2),
          )
        : "—",
      note: "pending, held, available & transit",
      href: "payouts",
    },
  ];
  return (
    <div className="admin-overview">
      <section className="admin-hero">
        <div>
          <h1>Welcome back, Admin!</h1>
          <p>
            Here’s what’s happening with your Pine Book Publishing marketplace
            today.
          </p>
        </div>
        <details className="admin-date-picker">
          <summary>
            <AdminIcon name="calendar" size={20} />
            {date(from)} – {date(to)}
            <AdminIcon name="chevron" size={15} />
          </summary>
          <form method="get">
            <label>
              From
              <input type="date" name="from" defaultValue={from} required />
            </label>
            <label>
              To
              <input
                type="date"
                name="to"
                defaultValue={to}
                min={from}
                required
              />
            </label>
            <label>
              Currency
              <select
                name="currency"
                aria-label="Dashboard currency"
                defaultValue={currency}
              >
                <option>USD</option>
                <option>CAD</option>
              </select>
            </label>
            <button type="submit">Apply date range</button>
          </form>
        </details>
      </section>
      {invalidRange ? (
        <p role="alert" className="admin-inline-notice">
          Choose an ordered date range of no more than 367 days. Showing this
          month instead.
        </p>
      ) : null}
      {report.error ? (
        <p role="status" className="admin-inline-notice">
          Sales report: {report.error}
        </p>
      ) : null}
      <div className="admin-stat-grid">
        {stats.map((stat, index) => (
          <Link
            prefetch={false}
            className={`admin-stat admin-stat-${index}`}
            key={stat.label}
            href={"/admin/" + stat.href}
          >
            <div className="admin-stat-label">
              <span className="admin-stat-icon">
                <AdminIcon name={stat.icon} size={24} />
              </span>
              {stat.label}
            </div>
            <div className="admin-stat-value">
              {stat.value}
              <Delta current={stat.current} previous={stat.previous} />
            </div>
            <small>{stat.note}</small>
            <MiniBars values={index < 2 ? spark : []} />
          </Link>
        ))}
      </div>
      <div className="admin-overview-grid">
        <Card title="Sales & Orders Overview" className="admin-sales-panel">
          <div className="admin-sales-content">
            <div className="admin-chart-area">
              <RevenueChart
                points={chart}
                currency={currency}
                from={from}
                to={to}
              />
            </div>
            <div className="admin-chart-summary">
              <div>
                <small>Revenue · {currency}</small>
                <strong>{money(current?.gross)}</strong>
                <Delta
                  current={current ? Number(current.gross) : undefined}
                  previous={prior ? Number(prior.gross) : undefined}
                />
                <MiniBars blue values={spark} />
              </div>
              <div>
                <small>Captured orders</small>
                <strong>{report.data?.orders.toLocaleString() ?? "—"}</strong>
                <Delta
                  current={report.data?.orders}
                  previous={previous.data?.orders}
                />
                <MiniBars
                  blue
                  values={chart.slice(-14).map((row) => row.orders)}
                />
              </div>
            </div>
          </div>
        </Card>
        <Card
          title="Seller Approval Queue"
          href="/admin/seller-applications"
          className="admin-approval-panel"
        >
          <div className="admin-table-scroll">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Applicant</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Submitted</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {applicationRows.length ? (
                  applicationRows.map((row) => (
                    <TableRow key={text(row.id)}>
                      <TableCell>
                        <Link
                          prefetch={false}
                          className="admin-person"
                          href={"/admin/seller-applications/" + row.id}
                        >
                          <span className="admin-table-avatar">
                            {text(
                              row.proposed_name ??
                                row.display_name ??
                                row.legal_name,
                              "S",
                            ).slice(0, 1)}
                          </span>
                          <span>
                            <b>
                              {text(
                                row.proposed_name ??
                                  row.display_name ??
                                  row.legal_name,
                                "Seller #" + row.seller_id,
                              )}
                            </b>
                            <small>
                              {text(
                                row.contact_email ?? row.email,
                                "Application #" + row.id,
                              )}
                            </small>
                          </span>
                        </Link>
                      </TableCell>
                      <TableCell>
                        <span className="admin-type">
                          {text(
                            row.entity_type ??
                              row.seller_type ??
                              row.business_type,
                            "Seller",
                          )}
                        </span>
                      </TableCell>
                      <TableCell>{date(row.submitted_at)}</TableCell>
                      <TableCell>
                        <Status value={row.status} />
                      </TableCell>
                      <TableCell>
                        <Link
                          prefetch={false}
                          href={"/admin/seller-applications/" + row.id}
                          aria-label={"Review application " + row.id}
                        >
                          ⋮
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <Empty result={applications} columns={5} />
                )}
              </TableBody>
            </Table>
          </div>
        </Card>
        <Card title="Quick Actions" className="admin-quick-panel">
          <div className="admin-quick-actions">
            {[
              ["Review Book Catalog", "book", "catalog"],
              ["Approve Seller", "users", "seller-applications"],
              ["Review Submissions", "file", "book-approvals"],
              ["Create Promotion", "tag", "promotions"],
              ["Issue Payout", "wallet", "payouts"],
            ].map(([label, icon, href]) => (
              <Link prefetch={false} href={"/admin/" + href} key={href}>
                <AdminIcon name={icon} size={18} />
                {label}
              </Link>
            ))}
          </div>
        </Card>
        <Card
          title="Book Submission Moderation"
          href="/admin/book-approvals"
          className="admin-books-panel"
        >
          <div className="admin-table-scroll">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Title / Author</TableHead>
                  <TableHead>Format</TableHead>
                  <TableHead>Checks</TableHead>
                  <TableHead>Submitted</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {submissionRows.length ? (
                  submissionRows.map((row, index) => {
                    const snapshot =
                      typeof row.immutable_snapshot === "string"
                        ? (() => {
                            try {
                              return nested(JSON.parse(row.immutable_snapshot));
                            } catch {
                              return {};
                            }
                          })()
                        : nested(row.immutable_snapshot);
                    const book = nested(snapshot.book);
                    return (
                      <TableRow key={text(row.id)}>
                        <TableCell>
                          <Link
                            prefetch={false}
                            className="admin-person"
                            href={"/admin/book-approvals/" + row.id}
                          >
                            <span
                              className={`admin-book-thumb cover-${index % 4}`}
                            >
                              <AdminIcon name="book" size={16} />
                            </span>
                            <span>
                              <b>
                                {text(
                                  row.title ?? book.title,
                                  "Submission #" + row.id,
                                )}
                              </b>
                              <small>by {text(row.seller_name)}</small>
                            </span>
                          </Link>
                        </TableCell>
                        <TableCell>
                          {text(row.format, "Multi-format")}
                        </TableCell>
                        <TableCell>
                          <Link
                            prefetch={false}
                            className="admin-checks"
                            href={"/admin/book-approvals/" + row.id}
                            aria-label={
                              "Inspect validation checks for submission " +
                              row.id
                            }
                          >
                            <AdminIcon name="shield" size={17} />
                            <AdminIcon name="file" size={17} />
                          </Link>
                        </TableCell>
                        <TableCell>{date(row.submitted_at)}</TableCell>
                        <TableCell>
                          <Status value={row.status} />
                        </TableCell>
                        <TableCell>
                          <Link
                            prefetch={false}
                            href={"/admin/book-approvals/" + row.id}
                            aria-label={"Open submission " + row.id}
                          >
                            ⋮
                          </Link>
                        </TableCell>
                      </TableRow>
                    );
                  })
                ) : (
                  <Empty result={submissions} columns={6} />
                )}
              </TableBody>
            </Table>
          </div>
        </Card>
        <Card
          title="Order Operations"
          href="/admin/orders"
          className="admin-orders-panel"
        >
          <div className="admin-table-scroll">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order ID</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead>Format</TableHead>
                  <TableHead>Payment</TableHead>
                  <TableHead>POD Status</TableHead>
                  <TableHead>Tracking / Enrichment</TableHead>
                  <TableHead>Refund</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orderRows.length ? (
                  orderRows.map((row) => {
                    const item = nested(
                      Array.isArray(row.items) ? row.items[0] : null,
                    );
                    return (
                      <TableRow key={text(row.id)}>
                        <TableCell>
                          <Link
                            prefetch={false}
                            className="admin-order-id"
                            href={"/admin/orders/" + row.id}
                          >
                            #{text(row.order_number ?? row.id)}
                          </Link>
                        </TableCell>
                        <TableCell>
                          <Link
                            prefetch={false}
                            href={"/admin/orders/" + row.id}
                          >
                            {text(item.title, "Order details")}
                          </Link>
                        </TableCell>
                        <TableCell>{text(item.format)}</TableCell>
                        <TableCell>
                          <Status value={row.payment_status} />
                        </TableCell>
                        <TableCell>
                          <Status value={item.status ?? row.status} />
                        </TableCell>
                        <TableCell>
                          <Link
                            prefetch={false}
                            className="admin-tracking-link"
                            href={"/admin/orders/" + row.id}
                          >
                            View fulfillment
                          </Link>
                        </TableCell>
                        <TableCell>
                          {Array.isArray(row.refunds) && row.refunds.length ? (
                            <Link prefetch={false} href="/admin/refunds">
                              <Status value={nested(row.refunds[0]).status} />
                            </Link>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })
                ) : (
                  <Empty result={orders} columns={7} />
                )}
              </TableBody>
            </Table>
          </div>
        </Card>
        <Card
          title="Recent Support Tickets"
          href="/admin/support"
          className="admin-support-panel"
        >
          <Table>
            <TableBody>
              {supportRows.length ? (
                supportRows.map((row) => (
                  <TableRow key={text(row.id)}>
                    <TableCell>
                      <Link prefetch={false} href={"/admin/support/" + row.id}>
                        #{text(row.id)}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Link prefetch={false} href={"/admin/support/" + row.id}>
                        {text(row.subject)}
                        <small className="admin-cell-sub">
                          {date(row.created_at)}
                        </small>
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Status value={row.status} />
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <Empty result={support} columns={3} />
              )}
            </TableBody>
          </Table>
        </Card>
        <Card
          title="Finance & Payouts"
          href="/admin/finance"
          className="admin-finance-panel"
          action={currency}
        >
          <div className="admin-finance-stats">
            {[
              ["Available Balance", balance?.available_amount, "file"],
              ["Pending Payouts", balance?.pending_amount, "wallet"],
              ["In Transit", balance?.in_transit_amount, "shield"],
              ["Platform Commission", current?.commission, "coins"],
            ].map(([label, value, icon]) => (
              <Link
                prefetch={false}
                key={label}
                href={
                  "/admin/" +
                  (label === "Platform Commission" ? "commissions" : "finance")
                }
              >
                <small>{label}</small>
                <span>
                  <AdminIcon name={icon ?? "file"} size={21} />
                  <b>{money(value)}</b>
                </span>
                <em>
                  {label === "Platform Commission"
                    ? "recorded in period"
                    : "current ledger balance"}
                </em>
              </Link>
            ))}
          </div>
        </Card>
        <Card
          title="Recent Reconciliations"
          href="/admin/reconciliations"
          className="admin-recon-panel"
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Period</TableHead>
                <TableHead>Currency</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows(reconciliations.data).length ? (
                rows(reconciliations.data)
                  .slice(0, 4)
                  .map((row) => (
                    <TableRow key={text(row.id)}>
                      <TableCell>
                        <Link
                          prefetch={false}
                          href={"/admin/reconciliations/" + row.id}
                        >
                          {date(row.period_start ?? row.created_at)}
                        </Link>
                      </TableCell>
                      <TableCell>{text(row.currency)}</TableCell>
                      <TableCell>
                        <Status value={row.state} />
                      </TableCell>
                    </TableRow>
                  ))
              ) : (
                <Empty result={reconciliations} columns={3} />
              )}
            </TableBody>
          </Table>
        </Card>
        <Card
          title="CMS & Promotions"
          href="/admin/cms"
          className="admin-cms-panel"
          action="Manage"
        >
          <div className="admin-cms-list">
            {cmsRows.length ? (
              cmsRows.map((row, index) => (
                <Link
                  prefetch={false}
                  href={"/admin/cms/" + row.id}
                  key={text(row.id)}
                >
                  <span className={`admin-content-thumb cover-${index % 4}`}>
                    <AdminIcon name="book" size={16} />
                  </span>
                  <span>
                    <b>{text(row.title)}</b>
                    <small>{text(row.slug)}</small>
                  </span>
                  <Status value={row.status} />
                </Link>
              ))
            ) : (
              <p className="admin-empty">
                {content.error ?? "No content pages yet."}
              </p>
            )}
          </div>
        </Card>
        <Card
          title="Security & Audit"
          href="/admin/audit-logs"
          className="admin-security-panel"
        >
          <Link
            prefetch={false}
            className="admin-security-row"
            href="/security"
          >
            <span className="admin-security-icon">
              <AdminIcon name="lock" size={20} />
            </span>
            <span>
              <b>Two-Factor Authentication</b>
              <small>Your admin session is verified</small>
            </span>
            <span
              className="admin-security-switch"
              aria-label="Two-factor authentication enabled"
            />
          </Link>
          <Link
            prefetch={false}
            className="admin-security-row"
            href="/admin/monitoring"
          >
            <span className="admin-security-icon warning">
              <AdminIcon name="warning" size={20} />
            </span>
            <span>
              <b>Security & Activity Alerts</b>
              <small>Monitor events and readiness</small>
            </span>
            <span className="admin-status bad">Review</span>
          </Link>
          <h3>Latest Audit Logs</h3>
          <div className="admin-audit-list">
            {auditRows.length ? (
              auditRows.map((row) => (
                <Link
                  prefetch={false}
                  key={text(row.id)}
                  href="/admin/audit-logs"
                >
                  <AdminIcon name="arrow" size={10} />
                  <span>{text(row.action)}</span>
                  <small>{date(row.created_at)}</small>
                </Link>
              ))
            ) : (
              <small>{audit.error ?? "No audit events yet."}</small>
            )}
          </div>
        </Card>
      </div>
      <p className="admin-data-note">
        {currency} · Sales: {date(from)} – {date(to)} (UTC). Queues and ledger
        balances show their current state. Live payments, automated payouts and
        production POD remain gated.
      </p>
    </div>
  );
}
