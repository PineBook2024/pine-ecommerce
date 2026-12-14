"use client";
import { RecordTable } from "@/components/ui/data-table";
import {
  RecordDetails,
  RecordManager,
} from "@/components/admin/record-details";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import {
  financeClient,
  request,
  displayMoney,
  minorDecimal,
  type FinanceEarnings,
  type FinanceTransaction,
  type FinancePayout,
  type FinancePayoutDetail,
  type FinanceStatement,
  type FinanceAccount,
  type FinanceEligibility,
  type SellerDispute,
} from "@books/api-client";
export const finance = financeClient(<T,>(p: string, o?: RequestInit) =>
  request<T>("/api", p, o),
);
const today = () => new Date().toISOString().slice(0, 10);
const money = (amount: string | undefined, currency: "USD" | "CAD") =>
  displayMoney(amount ?? null, currency);
async function saveStatement(id: number) {
  const response = await fetch("/api/" + finance.statementPath(id));
  if (!response.ok)
    throw new Error(
      "Statement access expired or is unavailable. Refresh and sign in again.",
    );
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "seller-statement-" + id + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function SellerFinance({ view, id }: { view: string; id?: number }) {
  const [currency, setCurrency] = useState<"USD" | "CAD">("USD"),
    [from, setFrom] = useState(() => today().slice(0, 7) + "-01"),
    [to, setTo] = useState(today),
    [page, setPage] = useState(1),
    [last, setLast] = useState(1),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const [earnings, setEarnings] = useState<FinanceEarnings | null>(null),
    [transactions, setTransactions] = useState<FinanceTransaction[]>([]),
    [payouts, setPayouts] = useState<FinancePayout[]>([]),
    [detail, setDetail] = useState<FinancePayoutDetail | null>(null),
    [statements, setStatements] = useState<FinanceStatement[]>([]),
    [account, setAccount] = useState<FinanceAccount | null>(null),
    [eligibility, setEligibility] = useState<FinanceEligibility | null>(null),
    [disputes, setDisputes] = useState<SellerDispute[]>([]);
  const generation = useRef(0);
  const load = useCallback(async () => {
    const revision = ++generation.current;
    const query = new URLSearchParams({
      currency,
      from,
      to,
      page: String(page),
    }).toString();
    try {
      if (view === "earnings") {
        const [s, t] = await Promise.all([
          finance.earnings(query),
          finance.transactions(query),
        ]);
        if (revision !== generation.current) return;
        setEarnings(s.data);
        setTransactions(t.data.data);
        setLast(t.data.last_page);
      } else if (view === "payouts") {
        if (id) {
          const r = await finance.payout(id);
          if (revision !== generation.current) return;
          setDetail(r.data);
        } else {
          const [p, a, e] = await Promise.all([
            finance.payouts(query),
            finance.account(currency),
            finance.eligibility(currency),
          ]);
          if (revision !== generation.current) return;
          setPayouts(p.data.data);
          setLast(p.data.last_page);
          setAccount(a.data);
          setEligibility(e.data);
        }
      } else if (view === "statements") {
        const r = await finance.statements(query);
        if (revision !== generation.current) return;
        setStatements(r.data.data);
        setLast(r.data.last_page);
      } else {
        const r = await finance.sellerDisputes(query);
        if (revision !== generation.current) return;
        setDisputes(r.data.data);
        setLast(r.data.last_page);
      }
      setNotice("");
    } catch (e) {
      if (revision === generation.current)
        setNotice(e instanceof Error ? e.message : "Finance unavailable.");
    }
  }, [view, id, currency, from, to, page]);
  const cancelPending = useCallback(() => {
    generation.current++;
  }, []);
  useEffect(() => {
    void Promise.resolve().then(load);
    return cancelPending;
  }, [load, cancelPending]);
  async function action(
    fn: () => Promise<unknown>,
    message = "Action recorded. Provider events remain authoritative.",
  ) {
    setBusy(true);
    setNotice("");
    try {
      await fn();
      await load();
      setNotice(message);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  }
  const row = earnings?.currencies.find((c) => c.currency === currency);
  const max = Math.max(1, ...(row?.books.map((b) => b.gross_minor) ?? []));
  return (
    <section className="stack">
      <span className="eyebrow">Author finance</span>
      <h1>
        {view === "earnings"
          ? "Seller earnings"
          : view === "payouts"
            ? "Payout history"
            : view === "statements"
              ? "Seller statements"
              : "Sales disputes"}
      </h1>
      <p>
        Sandbox accounting. Live payouts remain blocked pending legal entity,
        country, provider and funds-flow approval. These balances are not a
        banking wallet.
      </p>
      <nav className="tabs">
        {["earnings", "payouts", "statements", "disputes"].map((v) => (
          <Link prefetch={false} href={"/seller/" + v} key={v}>
            {v}
          </Link>
        ))}
      </nav>
      <div className="bar">
        <label>
          Currency
          <select
            value={currency}
            onChange={(e) => {
              setCurrency(e.target.value as "USD" | "CAD");
              setPage(1);
            }}
          >
            <option>USD</option>
            <option>CAD</option>
          </select>
        </label>
        <label>
          From
          <input
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <label>
          To
          <input
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <button disabled={busy} onClick={() => void load()}>
          Refresh finance
        </button>
      </div>
      {notice ? <p role="status">{notice}</p> : null}
      {view === "earnings" && row ? (
        <>
          <div className="grid">
            {[
              ["Captured gross", row.gross],
              ["Commission", row.commission],
              ["Seller costs", row.seller_costs],
              ["Refund deductions", row.seller_refunds],
              ["Pending", row.balances.pending_amount],
              ["Held / reserve", row.balances.held_amount],
              ["Available", row.balances.available_amount],
              ["In transit", row.balances.in_transit_amount],
              ["Debt / future offset", row.balances.debt_amount],
            ].map(([label, amount]) => (
              <article className="panel" key={label}>
                <h2>{label}</h2>
                <p>{money(amount, currency)}</p>
              </article>
            ))}
          </div>
          <p>
            Sales totals use the selected period. Balances show the current
            journal position. Tax and customer shipping are platform
            liabilities; proceeds are reduced by your snapshotted fees and
            actual costs.
          </p>
          <section className="panel">
            <h2>Sales by book and format</h2>
            {row.books.length ? (
              row.books.map((b, n) => (
                <div key={n}>
                  <p>
                    {b.title} / {b.format}:{" "}
                    {money(minorDecimal(b.gross_minor), currency)}
                  </p>
                  <div
                    role="img"
                    aria-label={
                      b.title +
                      " gross sales " +
                      money(minorDecimal(b.gross_minor), currency)
                    }
                    style={{
                      background: "var(--accent)",
                      height: 14,
                      width: Math.max(1, (b.gross_minor / max) * 100) + "%",
                    }}
                  />
                </div>
              ))
            ) : (
              <p>No recognized sales in this period.</p>
            )}
          </section>
          {row.balances.holds.map((h) => (
            <p key={h.id}>
              Hold: {h.reason.replaceAll("_", " ")} /{" "}
              {money(h.amount, currency)} /{" "}
              {h.release_at
                ? "Review after " + h.release_at
                : "Manual review required"}
            </p>
          ))}
          <h2>Item-level earnings</h2>
          {transactions.map((t) => (
            <article className="panel" key={t.id}>
              <h3>
                {t.title} / {t.format}
              </h3>
              <p>
                Order {t.order_number}; gross {money(t.gross, t.currency)};
                basis {money(t.basis_amount, t.currency)}; commission{" "}
                {money(t.commission_amount, t.currency)}; proceeds before actual
                costs {money(t.seller_proceeds, t.currency)}.
              </p>
              <p>
                Rule {t.rule_version_id}; financial policy {t.policy_version_id}
                .
              </p>
            </article>
          ))}
        </>
      ) : null}
      {view === "payouts" ? (
        detail ? (
          <article className="panel">
            <h2>Payout {detail.id}</h2>
            <p>
              {money(detail.amount, detail.currency)} / {detail.status}
            </p>
            <p>
              Transfer: {detail.transfer_state ?? "not requested"}; bank payout:{" "}
              {detail.payout_state ?? "not requested"}.
            </p>
            <p>{detail.notice}</p>
            {detail.failure_code ? (
              <p>{detail.failure_code.replaceAll("_", " ")}</p>
            ) : null}
            <ol>
              {detail.events.map((e, n) => (
                <li key={n}>
                  {e.type} / {e.recorded_at}
                </li>
              ))}
            </ol>
          </article>
        ) : (
          <>
            <section className="panel">
              <h2>Connected payout account</h2>
              <p>
                {account?.verification_status ?? "Not verified"} /{" "}
                {account?.capability_status ?? "unavailable"}
              </p>
              <button
                disabled={busy}
                onClick={() =>
                  void action(
                    () => finance.onboard(currency),
                    "Mock onboarding created. No bank or KYC data was collected. A verified provider event is required before payout eligibility.",
                  )
                }
              >
                Start mock onboarding
              </button>
              <h3>Payout eligibility</h3>
              <p>
                {eligibility?.eligible
                  ? "Eligible for a reviewed mock payout batch"
                  : "Payout blocked"}
              </p>
              <ul>
                {eligibility?.reasons.map((r) => (
                  <li key={r}>{r.replaceAll("_", " ")}</li>
                ))}
              </ul>
              <p>A provider transfer is not confirmation of a bank deposit.</p>
            </section>
            {payouts.length ? (
              payouts.map((p) => (
                <article className="panel" key={p.id}>
                  <h3>
                    <Link prefetch={false} href={"/seller/payouts/" + p.id}>
                      Payout {p.id}
                    </Link>
                  </h3>
                  <p>
                    {money(p.amount, p.currency)} / {p.status} / transfer{" "}
                    {p.transfer_state ?? "pending"} / bank{" "}
                    {p.payout_state ?? "pending"}
                  </p>
                  {p.failure_code ? (
                    <p>{p.failure_code.replaceAll("_", " ")}</p>
                  ) : null}
                </article>
              ))
            ) : (
              <p>No payouts in this currency.</p>
            )}
          </>
        )
      ) : null}
      {view === "statements" ? (
        <>
          <button
            disabled={busy}
            onClick={() =>
              void action(
                () => finance.statement(currency, from, to),
                "Private statement generated from the ledger checkpoint.",
              )
            }
          >
            Generate statement for selected period
          </button>
          {statements.length ? (
            statements.map((s) => (
              <article className="panel" key={s.id}>
                <h2>
                  {s.currency} statement / {s.period_start} to {s.period_end}
                </h2>
                <p>
                  Checkpoint {s.ledger_checkpoint} / {s.status}
                </p>
                <button
                  disabled={busy}
                  onClick={() =>
                    void action(
                      () => saveStatement(s.id),
                      "Statement download prepared.",
                    )
                  }
                >
                  Download statement {s.id}
                </button>
              </article>
            ))
          ) : (
            <p>No statements yet.</p>
          )}
        </>
      ) : null}
      {view === "disputes" ? (
        disputes.length ? (
          disputes.map((d) => (
            <article key={d.id} className="panel">
              <h2>
                Dispute {d.id}: {d.stage}
              </h2>
              <p>
                {d.reason} / outcome {d.final_outcome ?? "under review"} /
                deadline {d.deadline ?? "not supplied"}
              </p>
              {d.allocations.map((a) => (
                <p key={a.order_item_id}>
                  Your item {a.order_item_id}: held{" "}
                  {money(a.held_amount, d.currency)}; recognized loss{" "}
                  {money(a.lost_amount, d.currency)}.
                </p>
              ))}
            </article>
          ))
        ) : (
          <p>No disputes affecting your sales.</p>
        )
      ) : null}
      {!id ? (
        <nav aria-label="Finance pages">
          <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </button>
          <span>
            Page {page} of {last}
          </span>
          <button disabled={page >= last} onClick={() => setPage((p) => p + 1)}>
            Next
          </button>
        </nav>
      ) : null}
    </section>
  );
}
export function FormAction({
  title,
  children,
  onSubmit,
  busy,
}: {
  title: string;
  children: React.ReactNode;
  onSubmit: (data: FormData) => Promise<unknown>;
  busy: boolean;
}) {
  const [error, setError] = useState("");
  return (
    <form
      method="post"
      className="panel form"
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        setError("");
        void onSubmit(data).catch((e) =>
          setError(e instanceof Error ? e.message : "Action failed."),
        );
      }}
    >
      <h2>{title}</h2>
      {children}
      <button disabled={busy}>{title}</button>
      {error ? <p role="alert">{error}</p> : null}
    </form>
  );
}

export function AdminFinance({ view, id }: { view: string; id?: number }) {
  const [currency, setCurrency] = useState<"USD" | "CAD">("USD"),
    [page, setPage] = useState(1),
    [last, setLast] = useState(1),
    [rows, setRows] = useState<unknown[]>([]),
    [overview, setOverview] = useState<unknown>(null),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const load = useCallback(async () => {
    const revision = ++generation.current;
    const q = new URLSearchParams({ currency, page: String(page) }).toString();
    try {
      if (view === "finance") {
        const r = await finance.overview(currency);
        if (revision === generation.current) setOverview(r.data);
      }
      const response =
        view === "finance"
          ? await finance.policies(page)
          : view === "commissions"
            ? await finance.commissions(q)
            : view === "ledger"
              ? await finance.ledger(q)
              : view === "payout-batches"
                ? await finance.batches(page)
                : view === "payouts"
                  ? await finance.payouts(q, true)
                  : view === "balance-holds"
                    ? await finance.holds(q)
                    : view === "adjustments"
                      ? await finance.adjustments(page)
                      : view === "disputes"
                        ? await finance.disputes(q)
                        : view === "finance-exceptions"
                          ? await finance.exceptions(q)
                          : id
                            ? null
                            : await finance.reconciliations(q);
      if (revision !== generation.current) return;
      if (response) {
        setRows(response.data.data);
        setLast(response.data.last_page);
      }
      if ((view === "reconciliations" || view === "reconciliation") && id) {
        const r = await finance.reconciliation(id, page);
        if (revision !== generation.current) return;
        setOverview(r.data.run);
        setRows(r.data.items.data);
        setLast(r.data.items.last_page);
      }
      setNotice("");
    } catch (e) {
      if (revision === generation.current)
        setNotice(e instanceof Error ? e.message : "Finance unavailable.");
    }
  }, [view, id, currency, page]);
  const cancelPending = useCallback(() => {
    generation.current++;
  }, []);
  useEffect(() => {
    void Promise.resolve().then(load);
    return cancelPending;
  }, [load, cancelPending]);
  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setNotice("");
    try {
      await fn();
      await load();
      setNotice(
        "Recorded. Separate approval and verified provider events are required where applicable.",
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Action failed.");
      throw e;
    } finally {
      setBusy(false);
    }
  }
  const text = (d: FormData, k: string) => String(d.get(k) ?? "");
  const number = (d: FormData, k: string) => Number(text(d, k));
  const field = (
    name: string,
    label: string,
    type = "text",
    required = true,
  ) => (
    <label key={name}>
      {label}
      <input name={name} type={type} required={required} />
    </label>
  );
  return (
    <section className="stack">
      <span className="eyebrow">Finance operations</span>
      <a
        href={
          "/api/admin/finance/export?" +
          new URLSearchParams({
            currency,
            from: today().slice(0, 7) + "-01",
            to: today(),
          }).toString()
        }
      >
        Export current-month platform ledger CSV
      </a>
      <h1>
        {view === "finance"
          ? "Financial control center"
          : view.replaceAll("-", " ")}
      </h1>
      <p>
        Mock payouts only. Create, review and approve with separate finance
        users. A provider transfer does not confirm a bank deposit.
      </p>
      <nav className="tabs">
        {[
          "finance",
          "commissions",
          "ledger",
          "payout-batches",
          "payouts",
          "balance-holds",
          "adjustments",
          "disputes",
          "reconciliations",
          "finance-exceptions",
        ].map((v) => (
          <Link prefetch={false} key={v} href={"/admin/" + v}>
            {v.replaceAll("-", " ")}
          </Link>
        ))}
      </nav>
      <label>
        Currency
        <select
          value={currency}
          onChange={(e) => {
            setCurrency(e.target.value as "USD" | "CAD");
            setPage(1);
          }}
        >
          <option>USD</option>
          <option>CAD</option>
        </select>
      </label>
      <button disabled={busy} onClick={() => void load()}>
        Refresh finance
      </button>
      {notice ? <p role="status">{notice}</p> : null}
      {overview ? (
        <section className="panel">
          <h2>Financial status</h2>
          <RecordDetails value={overview} />
        </section>
      ) : null}
      {view === "finance" ? (
        <FormAction
          title="Draft financial policy"
          busy={busy}
          onSubmit={(d) =>
            act(() =>
              finance.createPolicy({
                digital_hold_days: number(d, "digital_hold_days"),
                physical_hold_days: number(d, "physical_hold_days"),
                reserve_bps: number(d, "reserve_bps"),
                reserve_days: number(d, "reserve_days"),
                minimum_minor: number(d, "minimum_minor"),
                daily_limit_minor: number(d, "daily_limit_minor"),
                daily_count_limit: number(d, "daily_count_limit"),
                fee_payer: text(d, "fee_payer") as "seller" | "platform",
                pod_payer: text(d, "pod_payer") as "seller" | "platform",
              }),
            )
          }
        >
          {[
            ["digital_hold_days", "Digital hold days"],
            ["physical_hold_days", "Physical hold days"],
            ["reserve_bps", "Reserve basis points (100 = 1%)"],
            ["reserve_days", "Reserve duration days"],
            ["minimum_minor", "Minimum payout in cents"],
            ["daily_limit_minor", "Daily payout limit in cents"],
            ["daily_count_limit", "Daily payout count limit"],
          ].map(([n, l]) => field(n, l, "number"))}
          {["fee_payer", "pod_payer"].map((n) => (
            <label key={n}>
              {n.replaceAll("_", " ")}
              <select name={n}>
                <option value="platform">Platform</option>
                <option value="seller">Seller</option>
              </select>
            </label>
          ))}
          <p>
            Tax and customer shipping remain platform liabilities. Refund
            commissions reverse proportionally. Negative seller balances offset
            future earnings.
          </p>
        </FormAction>
      ) : null}
      {view === "commissions" ? (
        <FormAction
          title="Draft commission version"
          busy={busy}
          onSubmit={(d) =>
            act(() =>
              finance.createCommission({
                seller_id: number(d, "seller_id") || null,
                edition_format: (text(d, "edition_format") || null) as
                  | "pdf"
                  | "epub"
                  | "audiobook"
                  | "paperback"
                  | "hardcover"
                  | null,
                commission_type: text(d, "commission_type") as
                  "percent" | "fixed",
                rate_or_amount: text(d, "rate_or_amount"),
                currency: text(d, "currency") as "USD" | "CAD",
                minimum: text(d, "minimum") || null,
                maximum: text(d, "maximum") || null,
                start_at: text(d, "start_at"),
                end_at: text(d, "end_at") || null,
              }),
            )
          }
        >
          {field(
            "seller_id",
            "Seller ID (blank applies to all)",
            "number",
            false,
          )}
          <label>
            Format
            <select name="edition_format">
              <option value="">All supported formats</option>
              {["pdf", "epub", "audiobook", "paperback", "hardcover"].map(
                (f) => (
                  <option key={f}>{f}</option>
                ),
              )}
            </select>
          </label>
          <label>
            Commission type
            <select name="commission_type">
              <option value="percent">Percent in basis points</option>
              <option value="fixed">Fixed amount per copy</option>
            </select>
          </label>
          {field(
            "rate_or_amount",
            "Basis points (2000 = 20%) or fixed decimal amount",
          )}
          <input type="hidden" name="currency" value={currency} />
          {field("minimum", "Minimum commission (optional)", "text", false)}
          {field("maximum", "Maximum commission (optional)", "text", false)}
          {field("start_at", "Starts at", "datetime-local")}
          {field("end_at", "Ends at (optional)", "datetime-local", false)}
        </FormAction>
      ) : null}
      {view === "payout-batches" ? (
        <FormAction
          title="Create payout dry run"
          busy={busy}
          onSubmit={(d) =>
            act(() =>
              finance.batch(
                currency,
                text(d, "seller_ids")
                  .split(",")
                  .map((s) => Number(s.trim())),
                crypto.randomUUID(),
                text(d, "scheduled_at") || undefined,
              ),
            )
          }
        >
          {field("seller_ids", "Seller IDs separated by commas")}
          {field(
            "scheduled_at",
            "Scheduled execution (optional)",
            "datetime-local",
            false,
          )}
          <p>
            The dry run does not reserve funds. Approval and execution recheck
            eligibility and daily limits.
          </p>
        </FormAction>
      ) : null}
      {view === "balance-holds" ? (
        <FormAction
          title="Create manual risk hold"
          busy={busy}
          onSubmit={(d) =>
            act(() =>
              finance.hold(
                number(d, "seller_id"),
                currency,
                text(d, "amount"),
                text(d, "reason"),
                crypto.randomUUID(),
              ),
            )
          }
        >
          {field("seller_id", "Seller ID", "number")}
          {field("amount", "Hold amount")}
          {field("reason", "Reason (minimum 8 characters)")}
        </FormAction>
      ) : null}
      {view === "adjustments" ? (
        <FormAction
          title="Draft compensating adjustment"
          busy={busy}
          onSubmit={(d) =>
            act(() =>
              finance.adjust(
                {
                  seller_id: number(d, "seller_id"),
                  currency,
                  amount: text(d, "amount"),
                  reason_code: text(d, "reason_code") as
                    "seller_credit" | "seller_debit" | "cash_variance",
                  reason: text(d, "reason"),
                },
                crypto.randomUUID(),
              ),
            )
          }
        >
          {field("seller_id", "Seller ID", "number")}
          <label>
            Reason code
            <select name="reason_code">
              <option>seller_credit</option>
              <option>seller_debit</option>
              <option>cash_variance</option>
            </select>
          </label>
          {field("amount", "Decimal amount (cash variance may be signed)")}
          {field(
            "reason",
            "Reason and evidence reference (minimum 10 characters)",
          )}
          <p>
            Adjustments append journals. Seller credits remain pending for
            policy review.
          </p>
        </FormAction>
      ) : null}
      {(view === "reconciliations" || view === "reconciliation") && !id ? (
        <FormAction
          title="Import reconciliation statement"
          busy={busy}
          onSubmit={(d) =>
            act(() =>
              finance.reconcile(
                {
                  currency,
                  period_start: text(d, "period_start"),
                  period_end: text(d, "period_end"),
                  source_statement_ref: text(d, "source_statement_ref"),
                  ...(text(d, "records").trim()
                    ? { records: JSON.parse(text(d, "records")) }
                    : {}),
                },
                text(d, "signature") || undefined,
              ),
            )
          }
        >
          {field("period_start", "Period start", "date")}
          {field("period_end", "Period end", "date")}
          {field("source_statement_ref", "Unique provider statement reference")}
          <label>
            Authenticated records JSON (blank reads configured mock provider)
            <textarea name="records" rows={5} />
          </label>
          {field(
            "signature",
            "Statement HMAC signature (required for imported JSON)",
            "text",
            false,
          )}
          <p>
            Signatures are produced by the trusted statement importer. Provider
            credentials and signing secrets must never be entered here.
          </p>
        </FormAction>
      ) : null}
      {rows.length ? (
        <RecordTable
          title={view.replaceAll("-", " ") + " records"}
          data={rows as Record<string, unknown>[]}
          renderActions={(value, index) => {
            const r = value as Record<string, unknown>;
            const rid = Number(r.id);
            return (
              <RecordManager
                feedback={notice}
                title={`${view} ${rid || index}`}
              >
                <article className="panel" key={rid || index}>
                  <h2>
                    {view.replaceAll("-", " ")} #{rid}
                  </h2>
                  <RecordDetails value={value} />
                  {view === "finance" && r.state === "draft" ? (
                    <button
                      disabled={busy}
                      onClick={() =>
                        void act(() => finance.approvePolicy(rid)).catch(
                          () => {},
                        )
                      }
                    >
                      Approve policy {rid}
                    </button>
                  ) : null}
                  {view === "commissions" && r.state === "draft" ? (
                    <button
                      disabled={busy}
                      onClick={() =>
                        void act(() => finance.approveCommission(rid)).catch(
                          () => {},
                        )
                      }
                    >
                      Approve commission {rid}
                    </button>
                  ) : null}
                  {view === "payout-batches" ? (
                    <>
                      <button
                        disabled={busy || r.approval_status === "approved"}
                        onClick={() =>
                          void act(() => finance.approveBatch(rid)).catch(
                            () => {},
                          )
                        }
                      >
                        Approve batch {rid}
                      </button>
                      <button
                        disabled={busy || r.approval_status !== "approved"}
                        onClick={() =>
                          void act(() => finance.executeBatch(rid)).catch(
                            () => {},
                          )
                        }
                      >
                        Execute approved mock batch {rid}
                      </button>
                    </>
                  ) : null}
                  {view === "payouts" &&
                  ["transferring", "requested"].includes(String(r.status)) ? (
                    <FormAction
                      title="Retry existing provider request"
                      busy={busy}
                      onSubmit={(d) =>
                        act(() => finance.retryPayout(rid, text(d, "reason")))
                      }
                    >
                      {field("reason", "Lookup / retry reason")}
                    </FormAction>
                  ) : null}
                  {view === "balance-holds" &&
                  r.reason === "manual_risk" &&
                  r.status === "active" ? (
                    <FormAction
                      title="Release manual hold"
                      busy={busy}
                      onSubmit={(d) =>
                        act(() => finance.releaseHold(rid, text(d, "reason")))
                      }
                    >
                      {field("reason", "Release reason")}
                    </FormAction>
                  ) : null}
                  {view === "adjustments" && r.status === "draft" ? (
                    <button
                      disabled={busy}
                      onClick={() =>
                        void act(() => finance.approveAdjustment(rid)).catch(
                          () => {},
                        )
                      }
                    >
                      Approve adjustment {rid}
                    </button>
                  ) : null}
                  {view === "finance-exceptions" && r.status === "open" ? (
                    <FormAction
                      title="Resolve reviewed finance exception"
                      busy={busy}
                      onSubmit={(d) =>
                        act(() =>
                          finance.resolveException(
                            rid,
                            text(d, "reason"),
                            number(d, "reconciliation_run_id"),
                          ),
                        )
                      }
                    >
                      {field(
                        "reason",
                        "Resolution evidence (minimum 10 characters)",
                      )}
                      {field(
                        "reconciliation_run_id",
                        "Reviewed closed reconciliation ID",
                        "number",
                      )}
                    </FormAction>
                  ) : null}
                  {view === "disputes" && !r.final_outcome ? (
                    <FormAction
                      title="Record dispute evidence note"
                      busy={busy}
                      onSubmit={(d) =>
                        act(() => finance.evidence(rid, text(d, "note")))
                      }
                    >
                      {field(
                        "note",
                        "Internal evidence note (mock; not sent to provider)",
                      )}
                    </FormAction>
                  ) : null}
                  {view === "reconciliations" || view === "reconciliation" ? (
                    id ? (
                      !["matched", "resolved"].includes(
                        String(r.match_status),
                      ) ? (
                        <FormAction
                          title="Resolve reconciliation exception"
                          busy={busy}
                          onSubmit={(d) =>
                            act(() =>
                              finance.resolve(
                                rid,
                                text(d, "reason"),
                                number(d, "adjustment_id") || undefined,
                              ),
                            )
                          }
                        >
                          {field(
                            "reason",
                            "Resolution evidence (minimum 10 characters)",
                          )}
                          {field(
                            "adjustment_id",
                            "Approved cash variance adjustment ID (nonzero variance)",
                            "number",
                            false,
                          )}
                        </FormAction>
                      ) : null
                    ) : (
                      <Link
                        prefetch={false}
                        href={"/admin/reconciliations/" + rid}
                      >
                        Review statement {rid}
                      </Link>
                    )
                  ) : null}
                </article>
              </RecordManager>
            );
          }}
        />
      ) : (
        <p>No finance records on this page.</p>
      )}
      {(view === "reconciliations" || view === "reconciliation") && id ? (
        <button
          disabled={busy}
          onClick={() => void act(() => finance.review(id)).catch(() => {})}
        >
          Review and close reconciled period
        </button>
      ) : null}
      <nav aria-label="Finance pages">
        <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
          Previous
        </button>
        <span>
          Page {page} of {last}
        </span>
        <button disabled={page >= last} onClick={() => setPage((p) => p + 1)}>
          Next
        </button>
      </nav>
    </section>
  );
}
