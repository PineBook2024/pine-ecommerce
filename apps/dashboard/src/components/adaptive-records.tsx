"use client";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { RecordTable, recordLabel } from "./ui/data-table";
import type { Json } from "@books/api-client";
function cell(value: Json): string {
  if (value === null) return "—";
  if (typeof value === "object")
    return Array.isArray(value)
      ? value.map(cell).join(", ")
      : Object.entries(value)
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
          .map(([key, item]) => recordLabel(key) + ": " + cell(item))
          .join(" · ");
  return String(value);
}
export function AdaptiveRecords({
  rows,
  keys,
  links,
}: {
  rows: Record<string, Json>[];
  keys: string[];
  links: (string | null)[];
}) {
  const path = usePathname();
  if (path.startsWith("/admin") || path.startsWith("/seller"))
    return (
      <RecordTable
        data={rows}
        keys={keys}
        renderActions={
          links.some(Boolean)
            ? (_, index) => (
                <Link
                  prefetch={false}
                  className="bh-table-open"
                  href={links[index] ?? path}
                >
                  Open details ↗
                </Link>
              )
            : undefined
        }
      />
    );
  if (!rows.length)
    return (
      <div className="panel">
        <h3>Nothing here yet</h3>
        <p className="muted">New activity will appear here.</p>
      </div>
    );
  return (
    <div className="panel table-wrap">
      <table>
        <thead>
          <tr>
            {keys.map((key) => (
              <th key={key} scope="col">
                {recordLabel(key)}
              </th>
            ))}
            {links.some(Boolean) ? <th>Details</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={String(row.id ?? index)}>
              {keys.map((key) => (
                <td key={key}>
                  {/status$/.test(key) ? (
                    <span className="badge">{cell(row[key])}</span>
                  ) : (
                    cell(row[key])
                  )}
                </td>
              ))}
              {links.some(Boolean) ? (
                <td>
                  <Link prefetch={false} href={links[index] ?? path}>
                    Open
                  </Link>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
