import type { components } from "@books/api-contract";
export type DigitalEntitlement = components["schemas"]["DigitalEntitlement"];
export type DownloadGrant = components["schemas"]["DownloadGrant"];
export type OrderFulfillment = components["schemas"]["OrderFulfillment"];
export type FulfillmentShipment = components["schemas"]["FulfillmentShipment"];
export type PodProduct = components["schemas"]["PodProduct"];
export type FulfillmentException =
  components["schemas"]["FulfillmentException"];
export type PodOrderSummary = components["schemas"]["PodOrderSummary"];
export type PodOrderDetail = components["schemas"]["PodOrderDetail"];
export type FulfillmentPage<T> = {
  data: T[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
};
export type FulfillmentTransport = <T>(
  path: string,
  options?: RequestInit,
) => Promise<T>;
export function fulfillmentClient(send: FulfillmentTransport) {
  const post = <T>(path: string, body: unknown = {}) =>
    send<{ data: T }>(path, { method: "POST", body: JSON.stringify(body) });
  return {
    library: (query = "") =>
      send<{ data: FulfillmentPage<DigitalEntitlement> }>(`library?${query}`),
    entitlement: (id: number) =>
      send<{ data: DigitalEntitlement }>(`library/${id}`),
    download: (id: number) => post<DownloadGrant>(`library/${id}/download`),
    order: (id: number, seller = false) =>
      send<{ data: OrderFulfillment }>(
        `${seller ? "seller/" : ""}orders/${id}/fulfillment`,
      ),
    products: (page = 1) =>
      send<{ data: FulfillmentPage<PodProduct> }>(
        `seller/pod-products?page=${page}`,
      ),
    validate: (edition: number) =>
      post<{ queued: boolean; mode: string }>(
        `seller/editions/${edition}/pod-validation`,
      ),
    exceptions: (query = "") =>
      send<{ data: FulfillmentPage<FulfillmentException> }>(
        `admin/fulfillment/exceptions?${query}`,
      ),
    exceptionAction: (
      id: number,
      action: "retry" | "resolve",
      version: number,
      reason: string,
    ) =>
      post<{ queued?: boolean; resolved?: boolean; version?: number }>(
        `admin/fulfillment/exceptions/${id}/${action}`,
        { version, reason },
      ),
    podOrders: (query = "") =>
      send<{ data: FulfillmentPage<PodOrderSummary> }>(
        `admin/pod-orders?${query}`,
      ),
    podOrder: (id: number) =>
      send<{ data: PodOrderDetail }>(`admin/pod-orders/${id}`),
    cancel: (id: number, reason: string) =>
      post<PodOrderDetail>(`admin/pod-orders/${id}/cancel`, { reason }),
    shipments: (query = "") =>
      send<{ data: FulfillmentPage<FulfillmentShipment> }>(
        `admin/shipments?${query}`,
      ),
  };
}
