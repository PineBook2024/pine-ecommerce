"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./table";
import { Button } from "./button";
import { AdminIcon } from "../admin/icon";

export const recordLabel = (key: string) =>
  key
    .replaceAll("_", " ")
    .replaceAll("-", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
export function recordText(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Enabled" : "Disabled";
  if (typeof value === "object")
    return Array.isArray(value) ? `${value.length} items` : "View details";
  return String(value);
}
export function RecordStatus({ value }: { value: unknown }) {
  const text = recordText(value).replaceAll("_", " ");
  const tone =
    /^(approved|published|paid|succeeded|active|completed|closed|balanced|delivered|enabled|clean)$/i.test(
      text,
    )
      ? "success"
      : /failed|rejected|blocked|suspended|disabled|error|revoked/i.test(text)
        ? "danger"
        : /pending|draft|held|requested|waiting/i.test(text)
          ? "warning"
          : "neutral";
  return (
    <span className={`bh-status bh-status-${tone}`}>
      <i aria-hidden="true" />
      {text}
    </span>
  );
}

export function DataTable<TData>({
  data,
  columns,
  title = "Records",
  toolbar = true,
  initialHidden = [],
  renderActions,
}: {
  data: TData[];
  columns: ColumnDef<TData>[];
  title?: string;
  toolbar?: boolean;
  initialHidden?: string[];
  renderActions?: (row: TData, index: number) => ReactNode;
}) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [filter, setFilter] = useState("");
  const [visibility, setVisibility] = useState<VisibilityState>(() =>
    Object.fromEntries(initialHidden.map((key) => [key, false])),
  );
  // TanStack's table instance is intentionally managed by its own state adapter.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data,
    columns,
    state: {
      sorting,
      globalFilter: filter,
      columnVisibility: {
        ...Object.fromEntries(initialHidden.map((key) => [key, false])),
        ...visibility,
      },
    },
    getRowId: (row, index) =>
      row && typeof row === "object" && "id" in row && row.id != null
        ? String(row.id)
        : String(index),
    onSortingChange: setSorting,
    onGlobalFilterChange: setFilter,
    onColumnVisibilityChange: setVisibility,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: toolbar ? getPaginationRowModel() : undefined,
    initialState: { pagination: { pageIndex: 0, pageSize: 10 } },
    globalFilterFn: "includesString",
  });
  const count = table.getFilteredRowModel().rows.length;
  return (
    <section
      className={`bh-data-table ${toolbar ? "" : "bh-data-table-compact"}`}
      aria-label={title}
    >
      {toolbar ? (
        <div className="bh-table-toolbar">
          <div>
            <h2>{title}</h2>
            <p>{data.length.toLocaleString()} loaded records</p>
          </div>
          <div className="bh-table-tools">
            <div className="bh-table-search">
              <AdminIcon name="search" size={18} />
              <input
                aria-label={`Search ${title.toLowerCase()}`}
                placeholder="Search loaded records…"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              />
            </div>
            <details className="bh-column-menu">
              <summary>
                <AdminIcon name="settings" size={16} />
                Columns
                <AdminIcon name="chevron" size={14} />
              </summary>
              <div>
                {table
                  .getAllLeafColumns()
                  .filter((column) => column.getCanHide())
                  .map((column) => (
                    <label key={column.id}>
                      <input
                        type="checkbox"
                        checked={column.getIsVisible()}
                        disabled={
                          column.getIsVisible() &&
                          table
                            .getVisibleLeafColumns()
                            .filter((item) => item.getCanHide()).length <= 1
                        }
                        onChange={(event) =>
                          column.toggleVisibility(event.target.checked)
                        }
                      />
                      {recordLabel(column.id)}
                    </label>
                  ))}
              </div>
            </details>
          </div>
        </div>
      ) : null}
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => (
                <TableHead
                  key={header.id}
                  aria-sort={
                    header.column.getIsSorted() === "asc"
                      ? "ascending"
                      : header.column.getIsSorted() === "desc"
                        ? "descending"
                        : undefined
                  }
                >
                  {header.isPlaceholder ? null : header.column.getCanSort() ? (
                    <button
                      type="button"
                      className="bh-sort-button"
                      onClick={header.column.getToggleSortingHandler()}
                    >
                      {flexRender(
                        header.column.columnDef.header,
                        header.getContext(),
                      )}
                      <span aria-hidden="true">
                        {header.column.getIsSorted() === "asc"
                          ? "↑"
                          : header.column.getIsSorted() === "desc"
                            ? "↓"
                            : "↕"}
                      </span>
                    </button>
                  ) : (
                    flexRender(
                      header.column.columnDef.header,
                      header.getContext(),
                    )
                  )}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.length ? (
            table.getRowModel().rows.map((row) => (
              <TableRow key={row.id}>
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id}>
                    {cell.column.id === "actions" && renderActions
                      ? renderActions(row.original, row.index)
                      : flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell
                className="bh-table-empty"
                colSpan={Math.max(1, table.getVisibleLeafColumns().length)}
              >
                <span>
                  <AdminIcon name="file" size={28} />
                  <strong>
                    {filter ? "No matching records" : "No records yet"}
                  </strong>
                  <small>
                    {filter
                      ? "Try a different search or clear the filter."
                      : "New activity will appear here."}
                  </small>
                  {filter ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setFilter("")}
                    >
                      Clear search
                    </Button>
                  ) : null}
                </span>
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      {toolbar ? (
        <div className="bh-table-footer">
          <span>
            {count
              ? table.getState().pagination.pageIndex *
                  table.getState().pagination.pageSize +
                1
              : 0}
            –
            {Math.min(
              (table.getState().pagination.pageIndex + 1) *
                table.getState().pagination.pageSize,
              count,
            )}{" "}
            of {count} loaded records
          </span>
          <div>
            <label>
              Rows per page
              <select
                aria-label={`Rows per page for ${title.toLowerCase()}`}
                value={table.getState().pagination.pageSize}
                onChange={(event) =>
                  table.setPageSize(Number(event.target.value))
                }
              >
                {[10, 20, 50].map((size) => (
                  <option key={size}>{size}</option>
                ))}
              </select>
            </label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Previous page of ${title.toLowerCase()}`}
              disabled={!table.getCanPreviousPage()}
              onClick={() => table.previousPage()}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Next page of ${title.toLowerCase()}`}
              disabled={!table.getCanNextPage()}
              onClick={() => table.nextPage()}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

const secret =
  /password|secret|token|encrypted|private_storage|signature|request_hash|rights_declaration|provider_reference|metadata|totals_snapshot/i;
export function recordKeys(data: Record<string, unknown>[]) {
  const priority = [
    "id",
    "title",
    "order_number",
    "display_name",
    "proposed_name",
    "name",
    "email",
    "code",
    "status",
    "state",
    "payment_status",
    "currency",
    "total",
    "amount",
    "created_at",
  ];
  return [...new Set([...priority, ...data.flatMap((row) => Object.keys(row))])]
    .filter(
      (key) =>
        !secret.test(key) &&
        data.some(
          (row) =>
            key in row && (row[key] === null || typeof row[key] !== "object"),
        ),
    )
    .slice(0, 24);
}
export function RecordTable({
  data,
  title = "Records",
  renderActions,
  toolbar = true,
  keys: suppliedKeys,
}: {
  data: Record<string, unknown>[];
  title?: string;
  renderActions?: (row: Record<string, unknown>, index: number) => ReactNode;
  toolbar?: boolean;
  keys?: string[];
}) {
  const keys = useMemo(
    () => suppliedKeys ?? recordKeys(data),
    [suppliedKeys, data],
  );
  const columns = useMemo<ColumnDef<Record<string, unknown>>[]>(
    () => [
      ...keys.map((key) => ({
        id: key,
        accessorFn: (row: Record<string, unknown>) =>
          row[key] == null ? "" : row[key],
        header: recordLabel(key),
        cell: ({ row }: { row: { original: Record<string, unknown> } }) =>
          /status|state|scanning/.test(key) ? (
            <RecordStatus value={row.original[key]} />
          ) : (
            <span
              className={
                /^(title|name|order_number|display_name|proposed_name)$/.test(
                  key,
                )
                  ? "bh-cell-primary"
                  : ""
              }
              title={recordText(row.original[key])}
            >
              {recordText(row.original[key])}
            </span>
          ),
        sortingFn: (
          a: { original: Record<string, unknown> },
          b: { original: Record<string, unknown> },
        ) => {
          const x = recordText(a.original[key]);
          const y = recordText(b.original[key]);
          return /^-?\d+(\.\d+)?$/.test(x) && /^-?\d+(\.\d+)?$/.test(y)
            ? Number(x) - Number(y)
            : x.localeCompare(y, undefined, { numeric: true });
        },
      })),
      ...(renderActions
        ? [
            {
              id: "actions",
              header: "Actions",
              enableSorting: false,
              enableHiding: false,
              cell: ({
                row,
              }: {
                row: { original: Record<string, unknown>; index: number };
              }) => renderActions(row.original, row.index),
            },
          ]
        : []),
    ],
    [keys, renderActions],
  );
  return (
    <DataTable
      data={data}
      columns={columns}
      title={title}
      toolbar={toolbar}
      initialHidden={keys.slice(7)}
      renderActions={renderActions}
    />
  );
}
