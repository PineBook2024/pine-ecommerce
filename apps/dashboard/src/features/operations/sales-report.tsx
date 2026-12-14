"use client";
import { useState } from "react";
import {
  type SalesReport,
  displayMoney,
  minorDecimal,
} from "@books/api-client";
import { AdminIcon } from "@/components/admin/icon";
import { RecordTable } from "@/components/ui/data-table";
const metrics = [
  ["gross", "Gross", "bars", "teal"],
  ["discounts", "Discounts", "tag", "pink"],
  ["taxes", "Taxes", "file", "blue"],
  ["refunds", "Refunds", "refund", "orange"],
  ["commission", "Commission", "coins", "purple"],
  ["seller_costs", "Seller Costs", "wallet", "teal"],
  ["net_retail", "Net Retail", "trend", "green"],
] as const;
const groups = [
  ["daily", "calendar"],
  ["books", "book"],
  ["formats", "file"],
  ["sellers", "users"],
] as const;
export function AdminSalesReport({
  scope = "admin",
  report,
  error,
  currency,
  from,
  to,
  onCurrency,
  onFrom,
  onTo,
  refresh,
  exportHref,
  page,
  onPage,
}: {
  scope?: "admin" | "seller";
  report: SalesReport | null;
  error: string;
  currency: "USD" | "CAD";
  from: string;
  to: string;
  onCurrency: (v: "USD" | "CAD") => void;
  onFrom: (v: string) => void;
  onTo: (v: string) => void;
  refresh: () => Promise<void>;
  exportHref: string;
  page: number;
  onPage: (v: number) => void;
}) {
  const [refreshing, setRefreshing] = useState(false);
  return (
    <section
      className="sales-report"
      aria-busy={(!report && !error) || refreshing}
    >
      <div className="sales-heading">
        <svg
          className="sales-book-art"
          viewBox="0 0 600 150"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M0 110 Q100 20 230 72 T600 18 V150H0Z"
            fill="#ccebe2"
            opacity=".45"
          />
          <path
            d="M205 145 225 40Q305 40 360 115Q410 45 555 30L580 145M205 145Q290 90 360 145Q450 92 580 145M360 115V145"
            fill="#f8fffc"
            stroke="#def2eb"
            strokeWidth="5"
          />
          <path
            d="M565 150Q570 75 590 15M575 100Q535 85 555 60Q583 64 575 100M582 65Q561 38 582 20Q604 38 582 65M577 113Q605 72 599 70Q568 77 577 113"
            fill="#8ac7b5"
          />
        </svg>
        <h1>
          {scope === "seller"
            ? "Seller sales reports"
            : "Platform Sales Reports"}
        </h1>
        <p>
          Verified captures only. USD and CAD remain separate; no inferred
          settlement or exchange conversion.
        </p>
      </div>
      <div className="sales-filters">
        <label>
          Report currency
          <div className="sales-currency">
            <span aria-hidden="true">$</span>
            <select
              aria-label="Report currency"
              value={currency}
              onChange={(e) => onCurrency(e.target.value as "USD" | "CAD")}
            >
              <option>USD</option>
              <option>CAD</option>
            </select>
          </div>
        </label>
        <label>
          Period from
          <input
            type="date"
            value={from}
            onChange={(e) => onFrom(e.target.value)}
          />
        </label>
        <label>
          Period to
          <input
            type="date"
            value={to}
            onChange={(e) => onTo(e.target.value)}
          />
        </label>
        <button
          disabled={refreshing}
          onClick={async () => {
            setRefreshing(true);
            try {
              await refresh();
            } finally {
              setRefreshing(false);
            }
          }}
        >
          <AdminIcon name="refresh" size={17} />
          {refreshing ? "Refreshing..." : "Refresh report"}
        </button>
        <a className="sales-export" href={exportHref}>
          <AdminIcon name="download" size={18} />
          Export report CSV
        </a>
      </div>
      {error && <p role="alert">{error}</p>}
      {!report && !error && (
        <div className="route-loader" role="status" aria-label="Loading report">
          <span className="route-spinner" />
        </div>
      )}
      <div className="sales-metrics">
        {metrics.map(([key, label, icon, tone]) => (
          <article key={key} className={`sales-metric sales-${tone}`}>
            <div>
              <span className="sales-icon">
                <AdminIcon name={icon} />
              </span>
              <h2>{label}</h2>
            </div>
            <p>
              {report ? (
                <>
                  <span>{report.currency}</span>{" "}
                  {"$" +
                    new Intl.NumberFormat("en-US", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    }).format(Number(report.totals[key] ?? "0.00"))}
                </>
              ) : (
                "..."
              )}
            </p>
          </article>
        ))}
      </div>
      <p className="sales-notice">
        <span aria-hidden="true">&#9432;</span>
        {report?.notice ??
          "Reports include verified captured sales only. Choose a currency and reporting period above."}
      </p>
      <div className="sales-groups">
        {groups
          .filter(([key]) => scope === "admin" || key !== "sellers")
          .map(([key, icon]) => {
            const rows = report?.[key] ?? [];
            const max = Math.max(1, ...rows.map((r) => r.gross_minor));
            return (
              <section className="sales-group" key={key}>
                <div className="sales-group-heading">
                  <span className="sales-icon">
                    <AdminIcon name={icon} />
                  </span>
                  <div>
                    <h2>Sales by {key}</h2>
                    <p>
                      {rows.length
                        ? `${rows.length} ${key === "daily" ? "days" : key} with captured sales`
                        : report
                          ? "No captured sales in this period."
                          : "Loading captured sales..."}
                    </p>
                  </div>
                </div>
                {rows.length ? (
                  <div className="sales-chart">
                    {rows.map((r) => (
                      <div className="sales-chart-row" key={r.key}>
                        <div>
                          <strong>{r.label}</strong>
                          <span>
                            {displayMoney(
                              minorDecimal(r.gross_minor),
                              report!.currency,
                            )}{" "}
                            ... {r.units} units
                          </span>
                        </div>
                        <div className="sales-track">
                          <span
                            role="img"
                            aria-label={`${r.label} gross sales`}
                            style={{
                              width:
                                Math.max(1, (r.gross_minor / max) * 100) + "%",
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="sales-empty">
                    <div className="sales-empty-art" aria-hidden="true">
                      {key === "daily" ? (
                        <div className="sales-empty-bars">
                          {[27, 12, 20, 38, 52, 34, 22, 44, 26].map(
                            (height, i) => (
                              <i key={i} style={{ height }} />
                            ),
                          )}
                        </div>
                      ) : (
                        <AdminIcon name={icon} size={58} />
                      )}
                    </div>
                    <strong>
                      {report ? "No sales data yet" : "Preparing your report"}
                    </strong>
                    <p>
                      Sales by{" "}
                      {key === "daily"
                        ? "day"
                        : key === "sellers"
                          ? "seller"
                          : key === "formats"
                            ? "format"
                            : "book"}{" "}
                      will appear here once data is available.
                    </p>
                  </div>
                )}
              </section>
            );
          })}
      </div>
      <RecordTable
        title="Sales Line Items"
        data={
          (report?.items.data ?? []) as unknown as Record<string, unknown>[]
        }
      />
      {report && report.items.last_page > 1 && (
        <nav className="sales-server-pages" aria-label="Report batches">
          <button disabled={page <= 1} onClick={() => onPage(page - 1)}>
            Previous batch
          </button>
          <span>
            Batch {page} of {report.items.last_page} ... {report.items.total}{" "}
            total line items
          </span>
          <button
            disabled={page >= report.items.last_page}
            onClick={() => onPage(page + 1)}
          >
            Next batch
          </button>
        </nav>
      )}
    </section>
  );
}
