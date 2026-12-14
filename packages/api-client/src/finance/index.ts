import type { components } from "@books/api-contract";
type Schema = components["schemas"];
export type FinanceBalance = Schema["FinanceBalance"];
export type FinanceEarnings = Schema["FinanceEarnings"];
export type FinanceTransaction = Schema["FinanceTransaction"];
export type FinancePayout = Schema["FinancePayout"];
export type FinancePayoutDetail = Schema["FinancePayoutDetail"];
export type FinanceStatement = Schema["FinanceStatement"];
export type FinanceAccount = Schema["FinanceAccount"];
export type FinanceEligibility = Schema["FinanceEligibility"];
export type FinanceOverview = Schema["FinanceOverview"];
export type FinancePolicy = Schema["FinancePolicy"];
export type FinancePolicyRules = Schema["FinancePolicyRules"];
export type FinanceCommission = Schema["FinanceCommission"];
export type FinanceCommissionInput = Schema["FinanceCommissionInput"];
export type FinanceJournal = Schema["FinanceJournal"];
export type FinanceBatch = Schema["FinanceBatch"];
export type FinanceAdjustment = Schema["FinanceAdjustment"];
export type FinanceDispute = Schema["FinanceDispute"];
export type SellerDispute = Schema["SellerDispute"];
export type FinanceReconRun = Schema["FinanceReconRun"];
export type FinanceReconItem = Schema["FinanceReconItem"];
export type FinanceReconInput = Schema["FinanceReconInput"];
export type FinanceException = Schema["FinanceException"];
export type FinancePage<T> = {
  data: T[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
};
export type FinanceTransport = <T>(
  path: string,
  options?: RequestInit,
) => Promise<T>;
export function financeClient(send: FinanceTransport) {
  const get = <T>(p: string) => send<{ data: T }>(p);
  const post = <T>(
    p: string,
    body: unknown = {},
    key?: string,
    headers: Record<string, string> = {},
  ) =>
    send<{ data: T }>(p, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { ...headers, ...(key ? { "Idempotency-Key": key } : {}) },
    });
  return {
    earnings: (query = "") =>
      get<FinanceEarnings>(`seller/earnings/summary?${query}`),
    transactions: (query = "") =>
      get<FinancePage<FinanceTransaction>>(
        `seller/earnings/transactions?${query}`,
      ),
    balances: (currency: "USD" | "CAD") =>
      get<FinanceBalance[]>(`seller/balances?currency=${currency}`),
    payouts: (query = "", admin = false) =>
      get<FinancePage<FinancePayout>>(
        `${admin ? "admin" : "seller"}/payouts?${query}`,
      ),
    payout: (id: number) => get<FinancePayoutDetail>(`seller/payouts/${id}`),
    account: (currency: "USD" | "CAD") =>
      get<FinanceAccount>(`seller/payout-account/status?currency=${currency}`),
    onboard: (currency: "USD" | "CAD") =>
      post<Schema["FinanceOnboarding"]>("seller/payout-account/onboarding", {
        currency,
      }),
    eligibility: (currency: "USD" | "CAD") =>
      get<FinanceEligibility>(`seller/payout-eligibility?currency=${currency}`),
    statements: (query = "") =>
      get<FinancePage<FinanceStatement>>(`seller/statements?${query}`),
    statement: (currency: "USD" | "CAD", from: string, to: string) =>
      post<{ id: number; status: string }>("seller/statements/generate", {
        currency,
        from,
        to,
      }),
    statementPath: (id: number) => `seller/statements/${id}/download`,
    sellerDisputes: (query = "") =>
      get<FinancePage<SellerDispute>>(`seller/disputes?${query}`),
    overview: (currency: "USD" | "CAD") =>
      get<FinanceOverview>(`admin/finance/overview?currency=${currency}`),
    policies: (page = 1) =>
      get<FinancePage<FinancePolicy>>(`admin/finance/policies?page=${page}`),
    createPolicy: (rules: FinancePolicyRules) =>
      post<FinancePolicy>("admin/finance/policies", rules),
    approvePolicy: (id: number) =>
      post<FinancePolicy>(`admin/finance/policies/${id}/approve`),
    commissions: (query = "") =>
      get<FinancePage<FinanceCommission>>(`admin/commissions?${query}`),
    createCommission: (input: FinanceCommissionInput) =>
      post<FinanceCommission>("admin/commissions", input),
    approveCommission: (id: number) =>
      post<FinanceCommission>(`admin/commissions/${id}/approve`),
    ledger: (query = "") =>
      get<FinancePage<FinanceJournal>>(`admin/ledger/transactions?${query}`),
    batches: (page = 1) =>
      get<FinancePage<FinanceBatch>>(`admin/payout-batches?page=${page}`),
    batch: (
      currency: "USD" | "CAD",
      seller_ids: number[],
      key: string,
      scheduled_at?: string,
    ) =>
      post<FinanceBatch>(
        "admin/payout-batches",
        { currency, seller_ids, scheduled_at },
        key,
      ),
    approveBatch: (id: number) =>
      post<FinanceBatch>(`admin/payout-batches/${id}/approve`),
    executeBatch: (id: number) =>
      post<{ queued: boolean; mode: string }>(
        `admin/payout-batches/${id}/execute`,
      ),
    retryPayout: (id: number, reason: string) =>
      post<{ queued: boolean }>(`admin/payouts/${id}/retry`, { reason }),
    holds: (query = "") =>
      get<FinancePage<Schema["FinanceHold"]>>(`admin/balance-holds?${query}`),
    hold: (
      seller_id: number,
      currency: "USD" | "CAD",
      amount: string,
      reason: string,
      key: string,
    ) =>
      post<{ id: number }>(
        "admin/balance-holds",
        { seller_id, currency, amount, reason },
        key,
      ),
    releaseHold: (id: number, reason: string) =>
      post<{ released: boolean }>(`admin/balance-holds/${id}/release`, {
        reason,
      }),
    adjustments: (page = 1) =>
      get<FinancePage<FinanceAdjustment>>(`admin/adjustments?page=${page}`),
    adjust: (
      input: {
        seller_id: number;
        currency: "USD" | "CAD";
        amount: string;
        reason_code: "seller_credit" | "seller_debit" | "cash_variance";
        reason: string;
      },
      key: string,
    ) => post<FinanceAdjustment>("admin/adjustments", input, key),
    approveAdjustment: (id: number) =>
      post<FinanceAdjustment>(`admin/adjustments/${id}/approve`),
    disputes: (query = "") =>
      get<FinancePage<FinanceDispute>>(`admin/disputes?${query}`),
    evidence: (id: number, note: string) =>
      post<{ recorded: boolean; provider_submission: string }>(
        `admin/disputes/${id}/evidence`,
        { note },
      ),
    reconciliations: (query = "") =>
      get<FinancePage<FinanceReconRun>>(`admin/reconciliations?${query}`),
    reconciliation: (id: number, page = 1) =>
      get<{ run: FinanceReconRun; items: FinancePage<FinanceReconItem> }>(
        `admin/reconciliations/${id}?page=${page}`,
      ),
    reconcile: (input: FinanceReconInput, signature?: string) =>
      post<FinanceReconRun>(
        "admin/reconciliations",
        input,
        undefined,
        signature ? { "X-Statement-Signature": signature } : {},
      ),
    resolve: (id: number, reason: string, adjustment_id?: number) =>
      post<{ resolved: boolean }>(`admin/reconciliation-items/${id}/resolve`, {
        reason,
        adjustment_id,
      }),
    review: (id: number) =>
      post<{ closed: boolean }>(`admin/reconciliations/${id}/review`),
    resolveException: (
      id: number,
      reason: string,
      reconciliation_run_id: number,
    ) =>
      post<{ resolved: boolean }>(`admin/finance/exceptions/${id}/resolve`, {
        reason,
        reconciliation_run_id,
      }),
    exceptions: (query = "") =>
      get<FinancePage<FinanceException>>(`admin/finance/exceptions?${query}`),
  };
}
export function minorDecimal(value: number): string {
  const n = Math.abs(value);
  return `${value < 0 ? "-" : ""}${Math.floor(n / 100)}.${String(n % 100).padStart(2, "0")}`;
}
