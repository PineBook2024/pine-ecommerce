import { AdaptiveRecords } from "./adaptive-records";
import { records, type Json } from "@books/api-client";
function summarize(value: Json): Json {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(summarize).join(", ");
  return Object.entries(value)
    .filter(([key]) =>
      [
        "title",
        "seller",
        "format",
        "currency",
        "pending",
        "available",
        "status",
      ].includes(key),
    )
    .map(
      ([key, item]) =>
        key
          .replaceAll("_", " ")
          .replace(/\b\w/g, (letter) => letter.toUpperCase()) +
        ": " +
        summarize(item),
    )
    .join(" · ");
}
export function Records({
  value,
  linkPrefix,
  linkField = "id",
}: {
  value: unknown;
  linkPrefix?: string;
  linkField?: string;
}) {
  const rows = records(value);
  const keys = [
    ...new Set([
      "title",
      "order_number",
      "status",
      "payment_status",
      "currency",
      "total",
      ...rows.flatMap((row) => Object.keys(row)),
    ]),
  ]
    .filter((k) => rows.some((r) => k in r))
    .filter(
      (k) =>
        ![
          "password",
          "two_factor_secret",
          "remember_token",
          "private_storage_key",
          "metadata",
          "totals_snapshot",
          "request_hash",
          "provider_reference",
          "rights_declaration",
          "snapshot",
        ].includes(k),
    )
    .slice(0, 8);
  const safeRows = rows.map((row) =>
    Object.fromEntries(keys.map((key) => [key, summarize(row[key] ?? null)])),
  );
  const links = rows.map((row) =>
    linkPrefix && row[linkField] != null ? linkPrefix + row[linkField] : null,
  );
  return <AdaptiveRecords rows={safeRows} keys={keys} links={links} />;
}
