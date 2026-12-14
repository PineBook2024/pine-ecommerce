import type { components } from "@books/api-contract";
export type DisplayPrice = components["schemas"]["DisplayPrice"];
export type PriceRevision = components["schemas"]["PriceRevision"];
export type PriceRevisionInput = components["schemas"]["PriceRevisionInput"];
export type PriceRevisionUpdateInput =
  components["schemas"]["PriceRevisionUpdateInput"];
export type PricingSku = components["schemas"]["PricingSku"];
export type SellerSkuPrices = components["schemas"]["SellerSkuPrices"];
export type PricingPolicy = components["schemas"]["PricingPolicy"];
export type PricingPromotion = components["schemas"]["PricingPromotion"];
export type PromotionInput = components["schemas"]["PromotionInput"];
export type PricingAudit = components["schemas"]["PricingAudit"];
export type Page<T> = {
  data: T[];
  meta: { current_page: number; last_page: number; total: number };
};
export type PricingTransport = <T>(
  path: string,
  options?: RequestInit,
) => Promise<T>;
export function pricingClient(transport: PricingTransport) {
  const write = <T>(path: string, input: unknown, method = "POST") =>
    transport<{ data: T }>(path, { method, body: JSON.stringify(input) });
  return {
    skus: (page = 1, bookId?: number) =>
      transport<Page<PricingSku>>(
        `seller/pricing/skus?page=${page}${bookId ? "&book_id=" + bookId : ""}`,
      ),
    prices: (sku: number) =>
      transport<{ data: SellerSkuPrices }>(`seller/skus/${sku}/prices`),
    create: (sku: number, input: PriceRevisionInput) =>
      write<PriceRevision>(`seller/skus/${sku}/price-revisions`, input),
    edit: (id: number, input: PriceRevisionUpdateInput) =>
      write<PriceRevision>(`seller/price-revisions/${id}`, input, "PATCH"),
    submit: (id: number, version: number) =>
      write<PriceRevision>(`seller/price-revisions/${id}/submit`, { version }),
    revisions: (query = "", admin = false) =>
      transport<Page<PriceRevision>>(
        `${admin ? "admin/pricing/revisions" : "seller/price-revisions"}?${query}`,
      ),
    decide: (
      id: number,
      version: number,
      reason: string,
      action: "approve" | "reject",
    ) =>
      write<PriceRevision>(`admin/pricing/revisions/${id}/${action}`, {
        version,
        reason,
      }),
    display: (sku: number, currency: "USD" | "CAD", market: "US" | "CA") =>
      transport<{ data: DisplayPrice }>(
        `public/skus/${sku}/price?currency=${currency}&market=${market}`,
      ),
    preview: (
      sku_id: number,
      currency: "USD" | "CAD",
      market: "US" | "CA",
      coupon?: string,
    ) =>
      write<DisplayPrice>("pricing/preview", {
        sku_id,
        currency,
        market,
        coupon,
      }),
    promotions: (admin = false, page = 1) =>
      transport<Page<PricingPromotion>>(
        `${admin ? "admin/pricing/promotions" : "seller/promotions"}?page=${page}`,
      ),
    savePromotion: (input: PromotionInput, admin = false, id?: number) =>
      write<PricingPromotion>(
        (admin ? "admin/pricing/promotions" : "seller/promotions") +
          (id ? "/" + id : ""),
        input,
        id ? "PATCH" : "POST",
      ),
    promotionAction: (
      id: number,
      version: number,
      reason: string,
      action: "approve" | "pause" | "cancel",
      admin = false,
    ) =>
      write<PricingPromotion>(
        action === "approve"
          ? `admin/promotions/${id}/approve`
          : `${admin ? "admin/pricing/promotions" : "seller/promotions"}/${id}/${action}`,
        { version, reason },
      ),
    policies: () =>
      transport<{ data: PricingPolicy[] }>("admin/pricing/policies"),
    policy: (id: number, input: unknown) =>
      write<PricingPolicy>(`admin/pricing/policies/${id}`, input, "PUT"),
    audit: (query = "") =>
      transport<Page<PricingAudit>>(`admin/pricing/audit?${query}`),
  };
}
export function displayMoney(
  amount: string | null,
  currency: "USD" | "CAD",
  locale = "en-US",
): string {
  return amount === null
    ? `${currency} price unavailable`
    : `${currency} ${new Intl.NumberFormat(locale, { style: "currency", currency }).format(Number(amount))}`;
}
