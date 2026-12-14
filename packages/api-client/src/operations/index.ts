export type OperationsPage<T> = {
  data: T[];
  current_page: number;
  last_page: number;
  total: number;
};
export type ContentPage = {
  id: number;
  slug: string;
  title: string;
  content: string;
  status: string;
  version: number;
  published_revision_id: number | null;
};
export type Revision = {
  id: number;
  page_id: number;
  version: number;
  title: string;
  content: string;
  meta_title: string | null;
  meta_description: string | null;
  state: string;
  starts_at: string | null;
  ends_at: string | null;
};
export type Campaign = {
  id: number;
  name: string;
  headline: string;
  body: string;
  href: string;
  market: string;
  channel: string;
  currency: "USD" | "CAD" | null;
  status: string;
  promotion_id: number | null;
  version: number;
  starts_at: string;
  ends_at: string;
};
export type ReportGroup = {
  key: string;
  label: string;
  units: number;
  gross_minor: number;
  refund_minor: number;
  net_retail_minor: number;
  /** Daily groups include distinct captured orders and recorded commission. */
  orders?: number;
  commission_minor?: number;
};
export type SalesReport = {
  currency: "USD" | "CAD";
  from: string;
  to: string;
  seller_id: number | null;
  source: string;
  orders: number;
  units: number;
  totals: Record<string, string>;
  daily: ReportGroup[];
  books: ReportGroup[];
  formats: ReportGroup[];
  sellers: ReportGroup[];
  promotion_redemptions: number;
  items: {
    data: {
      order_item_id: number;
      order_number: string;
      title: string;
      format: string;
      quantity: number;
      gross: string;
      refunds: string;
      commission: string;
      seller_costs: string;
    }[];
    current_page: number;
    last_page: number;
    total: number;
  };
  notice: string;
};
export type PublicHome = {
  banners: { id: number; title: string; href: string }[];
  collections: {
    id: number;
    slug: string;
    title: string;
    description: string | null;
  }[];
  campaigns: {
    id: number;
    headline: string;
    body: string;
    href: string;
    currency: "USD" | "CAD" | null;
    ends_at: string;
  }[];
};
export type Assessment = {
  environment: string;
  revision: string;
  checks: Record<string, boolean>;
  ready: boolean;
  production_launch: string;
  external_marketing: string;
  checked_at: string;
};
export type Transport = <T>(path: string, options?: RequestInit) => Promise<T>;
export function operationsClient(send: Transport) {
  const get = <T>(p: string) => send<{ data: T }>(p),
    write = <T>(p: string, body: unknown, method = "POST") =>
      send<{ data: T }>(p, { method, body: JSON.stringify(body) });
  return {
    pages: (page = 1) =>
      get<OperationsPage<ContentPage>>(`admin/content/pages?page=${page}`),
    page: (id: number) =>
      get<{ page: ContentPage; revisions: Revision[] }>(
        `admin/content/pages/${id}`,
      ),
    draft: (
      body: {
        slug?: string;
        title: string;
        content: string;
        meta_title?: string;
        meta_description?: string;
        version?: number;
      },
      id?: number,
    ) =>
      write<{ page: ContentPage; revision: Revision }>(
        id ? `admin/content/pages/${id}/drafts` : "admin/content/pages",
        body,
      ),
    publish: (
      id: number,
      version: number,
      starts_at?: string,
      ends_at?: string,
    ) =>
      write<{ page: ContentPage; revision: Revision }>(
        `admin/content/revisions/${id}/publish`,
        { version, starts_at, ends_at },
      ),
    archive: (id: number, version: number, reason: string) =>
      write<{ archived: boolean }>(`admin/content/pages/${id}/archive`, {
        version,
        reason,
      }),
    campaigns: (page = 1) =>
      get<OperationsPage<Campaign>>(`admin/marketing/campaigns?page=${page}`),
    campaign: (body: Record<string, unknown>, id?: number) =>
      write<Campaign>(
        `admin/marketing/campaigns${id ? "/" + id : ""}`,
        body,
        id ? "PATCH" : "POST",
      ),
    transition: (id: number, version: number, action: "publish" | "pause") =>
      write<Campaign>(`admin/marketing/campaigns/${id}/${action}`, { version }),
    assets: (kind: "banners" | "collections", page = 1) =>
      get<OperationsPage<Record<string, unknown>>>(
        `admin/content/${kind}?page=${page}`,
      ),
    asset: (
      kind: "banners" | "collections",
      body: Record<string, unknown>,
      id?: number,
    ) =>
      write<Record<string, unknown>>(
        `admin/content/${kind}${id ? "/" + id : ""}`,
        body,
        id ? "PATCH" : "POST",
      ),
    report: (scope: "seller" | "admin", query: string) =>
      get<SalesReport>(`${scope}/reporting/sales?${query}`),
    reportPath: (scope: "seller" | "admin", query: string) =>
      `${scope}/reporting/sales/export?${query}`,
    home: (query = "") => get<PublicHome>(`home?${query}`),
    publicPage: (slug: string) =>
      get<{
        slug: string;
        title: string;
        content: string;
        meta_title: string | null;
        meta_description: string | null;
      }>("pages/" + encodeURIComponent(slug)),
    preferences: () =>
      get<{
        opted_in: boolean;
        policy_version: string;
        delivery_status: string;
      }>("marketing/preferences"),
    preference: (opted_in: boolean) =>
      write<{ opted_in: boolean }>(
        "marketing/preferences",
        { opted_in },
        "PUT",
      ),
    overview: () =>
      get<{ assessment: Assessment; metrics: Record<string, number> }>(
        "admin/operations/overview",
      ),
    audit: (query = "") =>
      get<OperationsPage<Record<string, unknown>>>(
        `admin/operations/audit?${query}`,
      ),
    events: (page = 1) =>
      get<OperationsPage<Record<string, unknown>>>(
        `admin/operations/events?page=${page}`,
      ),
  };
}
