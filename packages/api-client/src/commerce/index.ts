import type { components } from "@books/api-contract";
export type CommerceQuoteInput = components["schemas"]["CommerceQuoteInput"];
export type CommerceCartUpdateInput =
  components["schemas"]["CommerceCartUpdateInput"];
export type CommerceCart = components["schemas"]["CommerceCart"];
export type CommerceQuote = components["schemas"]["CommerceQuote"];
export type CommerceSession = components["schemas"]["CommerceSession"];
export type CommerceOrder = components["schemas"]["CommerceOrder"];
export type CommerceRefund = components["schemas"]["CommerceRefund"];
export type CommercePayment = components["schemas"]["CommercePayment"];
export type CommerceSettings = components["schemas"]["CommerceSettings"];
export type CommerceAddress = components["schemas"]["CommerceAddress"];
export type CommercePage<T> = {
  data: T[];
  meta: { current_page: number; last_page: number; total: number };
};
export type CommerceTransport = <T>(
  path: string,
  options?: RequestInit,
) => Promise<T>;
export function commerceClient(send: CommerceTransport) {
  const write = <T>(
    path: string,
    body: unknown,
    method = "POST",
    key?: string,
  ) =>
    send<{ data: T }>(path, {
      method,
      body: JSON.stringify(body),
      ...(key ? { headers: { "Idempotency-Key": key } } : {}),
    });
  return {
    cart: (currency: "USD" | "CAD", market: "US" | "CA") =>
      send<{ data: CommerceCart }>(
        `cart?currency=${currency}&market=${market}`,
      ),
    item: (id: number, input: CommerceCartUpdateInput, remove = false) =>
      write<CommerceCart>(
        `cart/items/${id}`,
        input,
        remove ? "DELETE" : "PATCH",
      ),
    merge: (currency: "USD" | "CAD", market: "US" | "CA") =>
      write<CommerceCart>("cart/merge", { currency, market }),
    quote: (input: CommerceQuoteInput) =>
      write<CommerceQuote>("checkout/quotes", input),
    start: (quote_id: string, key: string) =>
      write<CommerceSession>("checkout/sessions", { quote_id }, "POST", key),
    payment: (id: string) =>
      write<CommerceSession>(`checkout/sessions/${id}/payment`, {}),
    status: (id: string) =>
      send<{ data: CommerceSession }>(`checkout/sessions/${id}/status`),
    cancel: (id: string) =>
      write<CommerceSession>(`checkout/sessions/${id}/cancel`, {}),
    orders: (scope: "customer" | "seller" | "admin" = "customer", query = "") =>
      send<CommercePage<CommerceOrder>>(
        `${scope === "customer" ? "" : scope + "/"}orders?${query}`,
      ),
    order: (id: number, scope: "customer" | "seller" | "admin" = "customer") =>
      send<{ data: CommerceOrder }>(
        `${scope === "customer" ? "" : scope + "/"}orders/${id}`,
      ),
    refund: (
      id: number,
      reason: string,
      items: { order_item_id: number; amount: string }[] | undefined,
      key: string,
    ) =>
      write<CommerceRefund>(
        `orders/${id}/refund-requests`,
        { reason, items },
        "POST",
        key,
      ),
    payments: (page = 1) =>
      send<CommercePage<CommercePayment>>(`admin/payments?page=${page}`),
    refunds: (page = 1) =>
      send<CommercePage<CommerceRefund>>(`admin/refunds?page=${page}`),
    approveRefund: (id: number, version: number, reason: string) =>
      write<CommerceRefund>(`admin/refunds/${id}/approve`, { version, reason }),
    reconcile: (id: number, reason: string) =>
      write<CommerceSession>(`admin/payments/${id}/reconcile`, { reason }),
    settings: () => send<{ data: CommerceSettings }>("admin/commerce/settings"),
    saveSettings: (input: unknown) =>
      write<CommerceSettings>("admin/commerce/settings", input, "PUT"),
    exceptions: () =>
      send<{
        data: {
          sessions: {
            id: string;
            status: string;
            failure_code: string | null;
          }[];
          events: {
            id: number;
            event_type: string;
            processing_status: string;
            last_error: string | null;
          }[];
          attempts: { id: number; status: string }[];
        };
      }>("admin/checkout-exceptions"),
    retryEvent: (id: number, reason: string) =>
      write<{ queued: boolean }>(`admin/payment-events/${id}/retry`, {
        reason,
      }),
    retryRefund: (id: number, reason: string) =>
      write<{ queued: boolean }>(`admin/refunds/${id}/retry`, { reason }),
    adminRefund: (input: unknown, key: string) =>
      write<CommerceRefund>("admin/refunds", input, "POST", key),
    cancelOrder: (id: number, reason: string) =>
      write<CommerceOrder>(`admin/orders/${id}/cancel`, { reason }),
  };
}
