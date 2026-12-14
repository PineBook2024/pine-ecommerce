import Link from "next/link";
import { records, type RecordData, type Json } from "@books/api-client";
const label = (s: string) =>
  s.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
function cell(v: Json): string {
  if (v === null) return "—";
  if (typeof v === "object")
    return Array.isArray(v)
      ? v.map(cell).join(", ")
      : Object.entries(v)
          .filter(([k]) =>
            [
              "title",
              "seller",
              "format",
              "currency",
              "pending",
              "available",
              "status",
            ].includes(k),
          )
          .map(([k, val]) => label(k) + ": " + cell(val))
          .join(" · ");
  return String(v);
}
export function Records({
  value,
  linkPrefix,
}: {
  value: unknown;
  linkPrefix?: string;
}) {
  const rows = records(value);
  if (!rows.length)
    return (
      <div className="panel">
        <h3>Nothing here yet</h3>
        <p className="muted">New activity will appear here.</p>
      </div>
    );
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
  return (
    <div className="panel table-wrap">
      <table>
        <thead>
          <tr>
            {keys.map((k) => (
              <th key={k} scope="col">
                {label(k)}
              </th>
            ))}
            {linkPrefix ? <th>Details</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row: RecordData, i) => (
            <tr key={String(row.id ?? i)}>
              {keys.map((k) => (
                <td key={k}>
                  {k === "status" || k.endsWith("_status") ? (
                    <span className="badge">{cell(row[k] ?? null)}</span>
                  ) : (
                    cell(row[k] ?? null)
                  )}
                </td>
              ))}
              {linkPrefix ? (
                <td>
                  <Link href={linkPrefix + row.id}>Open</Link>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
