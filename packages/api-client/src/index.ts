import type { components } from "@books/api-contract";
export type Category = components["schemas"]["Category"];
export type Book = components["schemas"]["Book"];
export { referenceCovers } from "./catalog-presentation";
export type Edition = components["schemas"]["Edition"];
export type Currency = "USD" | "CAD";
export type Json =
  null | boolean | number | string | Json[] | { [key: string]: Json };
export type RecordData = { [key: string]: Json };
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields: Record<string, string[]> = {},
    public requestId?: string,
  ) {
    super(message);
  }
}
export async function request<T>(
  base: string,
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(
    `${base.replace(/\/$/, "")}/${path.replace(/^\//, "")}`,
    {
      ...options,
      headers: {
        Accept: "application/json",
        ...(options.body && !(options.body instanceof FormData)
          ? { "Content-Type": "application/json" }
          : {}),
        ...options.headers,
      },
      cache: "no-store",
    },
  );
  const payload = await response.json().catch(() => {
    throw new ApiError(
      response.status,
      "INVALID_RESPONSE",
      "The service returned an unreadable response. Please retry.",
      {},
      response.headers.get("X-Request-ID") ?? undefined,
    );
  });
  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload.error?.code ?? "REQUEST_FAILED",
      payload.error?.message ?? "Unable to complete request.",
      payload.error?.fields ?? {},
      payload.error?.request_id,
    );
  }
  return payload as T;
}
export function records(value: unknown): RecordData[] {
  if (Array.isArray(value)) return value as RecordData[];
  if (value && typeof value === "object" && "data" in value)
    return records(value.data);
  return value && typeof value === "object" ? [value as RecordData] : [];
}
export type CatalogDraft = components["schemas"]["CatalogDraft"];
export type CatalogEditionDraft = components["schemas"]["CatalogEditionDraft"];
export type CatalogValidation = components["schemas"]["CatalogValidation"];
export type CatalogReview = components["schemas"]["CatalogReview"];
export type CatalogSubmission = components["schemas"]["CatalogSubmission"];
export type CatalogReviewDetail = components["schemas"]["CatalogReviewDetail"];
export type CatalogUploadIntent = components["schemas"]["CatalogUploadIntent"];
export * from "./pricing/index";
export * from "./commerce/index";
export * from "./fulfillment/index";
export * from "./finance/index";
export * from "./operations/index";
