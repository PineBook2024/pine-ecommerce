"use client";
import { AdminSalesReport } from "./sales-report";
import { RecordTable } from "@/components/ui/data-table";
import {
  RecordDetails,
  RecordManager,
} from "@/components/admin/record-details";
import {
  useCallback,
  useEffect,
  useState,
  type ReactNode,
  type FormEvent,
} from "react";
import Link from "next/link";
import {
  operationsClient,
  request,
  type ContentPage,
  type Revision,
  type Campaign,
  type SalesReport,
} from "@books/api-client";
const client = operationsClient(<T,>(p: string, o?: RequestInit) =>
  request<T>("/api", p, o),
);
const today = () => new Date().toISOString().slice(0, 10);
function TaskForm({
  title,
  busy,
  children,
  submit,
}: {
  title: string;
  busy: boolean;
  children: ReactNode;
  submit: (d: FormData) => Promise<unknown>;
}) {
  const [error, setError] = useState("");
  return (
    <form
      method="post"
      className="panel form"
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setError("");
        void submit(new FormData(e.currentTarget)).catch((e) =>
          setError(e instanceof Error ? e.message : "Request failed."),
        );
      }}
    >
      <h2>{title}</h2>
      {children}
      <button disabled={busy}>{title}</button>
      {error ? <p role="alert">{error}</p> : null}
    </form>
  );
}
const text = (d: FormData, k: string) => String(d.get(k) ?? "");
const input = (
  n: string,
  label: string,
  value = "",
  type = "text",
  required = true,
) => (
  <label key={n}>
    {label}
    <input name={n} defaultValue={value} type={type} required={required} />
  </label>
);
const pretty = (value: unknown) => <RecordDetails value={value} />;
export function AdvancedReport({ scope }: { scope: "seller" | "admin" }) {
  const [currency, setCurrency] = useState<"USD" | "CAD">("USD"),
    [from, setFrom] = useState(() => today().slice(0, 7) + "-01"),
    [to, setTo] = useState(today),
    [page, setPage] = useState(1),
    [report, setReport] = useState<SalesReport | null>(null),
    [error, setError] = useState("");
  const query = new URLSearchParams({
    currency,
    from,
    to,
    page: String(page),
  }).toString();
  const load = useCallback(async () => {
    try {
      const r = await client.report(scope, query);
      setReport(r.data);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Report unavailable.");
    }
  }, [scope, query]);
  useEffect(() => {
    let current = true;
    void client
      .report(scope, query)
      .then((r) => {
        if (current) {
          setReport(r.data);
          setError("");
        }
      })
      .catch((e) => {
        if (current) setError(e.message);
      });
    return () => {
      current = false;
    };
  }, [scope, query]);
  return (
    <AdminSalesReport
      scope={scope}
      report={report}
      error={error}
      currency={currency}
      from={from}
      to={to}
      onCurrency={(value) => {
        setCurrency(value);
        setPage(1);
      }}
      onFrom={(value) => {
        setFrom(value);
        setPage(1);
      }}
      onTo={(value) => {
        setTo(value);
        setPage(1);
      }}
      refresh={load}
      exportHref={"/api/" + client.reportPath(scope, query)}
      page={page}
      onPage={setPage}
    />
  );
}

export function OperationsWorkspace({
  view,
  id,
}: {
  view: string;
  id?: number;
}) {
  const [page, setPage] = useState(1),
    [last, setLast] = useState(1),
    [rows, setRows] = useState<unknown[]>([]),
    [detail, setDetail] = useState<{
      page: ContentPage;
      revisions: Revision[];
    } | null>(null),
    [overview, setOverview] = useState<unknown>(null),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [editing, setEditing] = useState<Campaign | null>(null),
    [preview, setPreview] = useState<Revision | null>(null),
    [auditAction, setAuditAction] = useState("");
  const load = useCallback(async () => {
    try {
      if (view === "cms" && id) {
        setDetail((await client.page(id)).data);
        return;
      }
      if (view === "monitoring") {
        setOverview((await client.overview()).data);
        return;
      }
      const r =
        view === "cms"
          ? await client.pages(page)
          : view === "marketing"
            ? await client.campaigns(page)
            : view === "banners" || view === "collections"
              ? await client.assets(view, page)
              : view === "audit-logs"
                ? await client.audit(
                    new URLSearchParams({
                      page: String(page),
                      action: auditAction,
                    }).toString(),
                  )
                : await client.events(page);
      setRows(r.data.data);
      setLast(r.data.last_page);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Operations unavailable.");
    }
  }, [view, id, page, auditAction]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
      await load();
      setNotice(
        "Saved. Publication and pricing approvals remain separately enforced.",
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Request failed.");
      throw e;
    } finally {
      setBusy(false);
    }
  }
  const selected = preview ?? detail?.revisions[0];
  return (
    <section className="stack">
      <h1>
        {view === "cms"
          ? "Website content"
          : view === "marketing"
            ? "Marketing campaigns"
            : view === "monitoring"
              ? "Operations and readiness"
              : view.replaceAll("-", " ")}
      </h1>
      <nav className="tabs">
        {[
          "cms",
          "banners",
          "collections",
          "marketing",
          "reports",
          "monitoring",
          "audit-logs",
          "request-events",
        ].map((v) => (
          <Link prefetch={false} href={"/admin/" + v} key={v}>
            {v.replaceAll("-", " ")}
          </Link>
        ))}
      </nav>
      <p>
        External marketing delivery, live payments, automated payouts and
        production POD remain disabled.
      </p>
      {notice ? <p role="status">{notice}</p> : null}
      <button disabled={busy} onClick={() => void load()}>
        Refresh workspace
      </button>
      {view === "audit-logs" ? (
        <label>
          Exact audit action
          <input
            value={auditAction}
            onChange={(e) => {
              setAuditAction(e.target.value);
              setPage(1);
            }}
          />
        </label>
      ) : null}
      {overview ? pretty(overview) : null}
      {view === "cms" ? (
        <>
          <TaskForm
            key={selected?.id ?? "new"}
            title={id ? "Save new content revision" : "Create draft page"}
            busy={busy}
            submit={(d) =>
              act(() =>
                client.draft(
                  {
                    slug: id ? undefined : text(d, "slug"),
                    title: text(d, "title"),
                    content: text(d, "content"),
                    meta_title: text(d, "meta_title"),
                    meta_description: text(d, "meta_description"),
                    version: detail?.page.version,
                  },
                  id,
                ),
              )
            }
          >
            {!id ? input("slug", "Stable page URL slug") : null}
            {input("title", "Page title", selected?.title)}
            <label>
              Plain text content
              <textarea
                name="content"
                rows={8}
                required
                defaultValue={selected?.content}
              />
            </label>
            {input(
              "meta_title",
              "SEO title",
              selected?.meta_title ?? "",
              "text",
              false,
            )}
            {input(
              "meta_description",
              "SEO description",
              selected?.meta_description ?? "",
              "text",
              false,
            )}
            <p>
              HTML is displayed as text. Saving creates a new revision; the
              published page stays available.
            </p>
          </TaskForm>
          {detail ? (
            <>
              <h2>Revision history and preview</h2>
              {detail.revisions.map((r) => (
                <article className="panel" key={r.id}>
                  <h3>
                    {r.title} / revision {r.version} / {r.state}
                  </h3>
                  <button onClick={() => setPreview(r)}>
                    Preview or restore revision {r.version} as new draft
                  </button>
                  <p style={{ whiteSpace: "pre-wrap" }}>{r.content}</p>
                  {r.state === "draft" ? (
                    <TaskForm
                      title={"Publish revision " + r.version}
                      busy={busy}
                      submit={(d) =>
                        act(() =>
                          client.publish(
                            r.id,
                            detail.page.version,
                            text(d, "starts_at") || undefined,
                            text(d, "ends_at") || undefined,
                          ),
                        )
                      }
                    >
                      {input(
                        "starts_at",
                        "Publish at UTC (blank = now)",
                        "",
                        "datetime-local",
                        false,
                      )}
                      {input(
                        "ends_at",
                        "Expire at UTC (optional)",
                        "",
                        "datetime-local",
                        false,
                      )}
                    </TaskForm>
                  ) : null}
                </article>
              ))}
              <TaskForm
                title="Archive page"
                busy={busy}
                submit={(d) =>
                  act(() =>
                    client.archive(
                      detail.page.id,
                      detail.page.version,
                      text(d, "reason"),
                    ),
                  )
                }
              >
                {input("reason", "Archive reason (minimum 8 characters)")}
              </TaskForm>
            </>
          ) : null}
        </>
      ) : null}
      {view === "marketing" ? (
        <>
          <Link prefetch={false} href="/admin/pricing">
            Manage existing price promotions and coupon approvals
          </Link>
          <TaskForm
            key={editing ? editing.id + ":" + editing.version : "new-campaign"}
            title={
              editing ? "Save campaign draft" : "Create marketing campaign"
            }
            busy={busy}
            submit={(d) =>
              act(() =>
                client.campaign(
                  {
                    name: text(d, "name"),
                    headline: text(d, "headline"),
                    body: text(d, "body"),
                    href: text(d, "href"),
                    market: text(d, "market"),
                    channel: text(d, "channel"),
                    currency: text(d, "currency") || null,
                    promotion_id: Number(text(d, "promotion_id")) || null,
                    starts_at: text(d, "starts_at"),
                    ends_at: text(d, "ends_at"),
                    version: editing?.version,
                  },
                  editing?.id,
                ),
              )
            }
          >
            {input("name", "Internal campaign name", editing?.name)}
            {input("headline", "Public campaign headline", editing?.headline)}
            <label>
              Campaign text
              <textarea name="body" required defaultValue={editing?.body} />
            </label>
            {input(
              "href",
              "Internal destination path",
              editing?.href ?? "/books",
            )}
            {["market", "channel", "currency"].map((n, i) => (
              <label key={n}>
                {n}
                <select
                  name={n}
                  defaultValue={
                    editing?.[n as "market" | "channel" | "currency"] ?? ""
                  }
                >
                  {(i === 0
                    ? ["all", "US", "CA"]
                    : i === 1
                      ? ["all", "web", "mobile"]
                      : ["", "USD", "CAD"]
                  ).map((v) => (
                    <option key={v} value={v}>
                      {v || "All currencies"}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            {input(
              "promotion_id",
              "Approved pricing promotion ID (optional)",
              editing?.promotion_id ? String(editing.promotion_id) : "",
              "number",
              false,
            )}
            {input("starts_at", "Campaign start UTC", editing?.starts_at ?? "")}
            {input("ends_at", "Campaign end UTC", editing?.ends_at ?? "")}
          </TaskForm>
        </>
      ) : null}
      {view === "banners" || view === "collections" ? (
        <TaskForm
          title={"Create " + view}
          busy={busy}
          submit={(d) =>
            act(() =>
              client.asset(
                view,
                view === "banners"
                  ? {
                      title: text(d, "title"),
                      image_url: text(d, "image_url"),
                      href: text(d, "href"),
                      starts_at: text(d, "starts_at"),
                      ends_at: text(d, "ends_at") || null,
                      status: text(d, "status"),
                    }
                  : {
                      title: text(d, "title"),
                      slug: text(d, "slug"),
                      description: text(d, "description"),
                      book_ids: text(d, "book_ids")
                        .split(",")
                        .map((x) => Number(x.trim()))
                        .filter(Boolean),
                      published: text(d, "status") === "published",
                    },
              ),
            )
          }
        >
          {input("title", "Title")}
          {view === "banners" ? (
            <>
              {input("image_url", "HTTPS image URL")}
              {input("href", "Internal link path", "/books")}
              {input("starts_at", "Start UTC", "")}
              {input("ends_at", "End UTC (optional)", "", "text", false)}
            </>
          ) : (
            <>
              {input("slug", "Collection URL slug")}
              {input("description", "Description", "", "text", false)}
              {input(
                "book_ids",
                "Book IDs in display order (comma separated)",
                "",
                "text",
                false,
              )}
            </>
          )}
          <label>
            Publication
            <select name="status">
              <option>draft</option>
              <option>published</option>
            </select>
          </label>
        </TaskForm>
      ) : null}
      {
        <RecordTable
          title={view.replaceAll("-", " ") + " records"}
          data={rows as Record<string, unknown>[]}
          renderActions={(r, index) => {
            const row = r as Record<string, unknown>;
            return (
              <RecordManager
                feedback={notice}
                title={`${view} ${String(row.id ?? index)}`}
              >
                <article className="panel" key={String(row.id ?? index)}>
                  {pretty(row)}
                  {view === "cms" ? (
                    <Link prefetch={false} href={"/admin/cms/" + row.id}>
                      Edit content and revisions
                    </Link>
                  ) : null}
                  {view === "marketing" ? (
                    <>
                      <button
                        onClick={(event) => {
                          event.currentTarget
                            .closest<HTMLDialogElement>("dialog")
                            ?.close();
                          setEditing(row as unknown as Campaign);
                          window.scrollTo({ top: 0 });
                        }}
                      >
                        Edit campaign (pause published campaigns first)
                      </button>
                      {(["publish", "pause"] as const).map((a) => (
                        <button
                          key={a}
                          disabled={busy}
                          onClick={() =>
                            void act(() =>
                              client.transition(
                                Number(row.id),
                                Number(row.version),
                                a,
                              ),
                            ).catch(() => {})
                          }
                        >
                          {a} campaign {String(row.id)}
                        </button>
                      ))}
                    </>
                  ) : null}
                  {view === "banners" || view === "collections" ? (
                    <button
                      disabled={busy}
                      onClick={() => {
                        const body = {
                          ...row,
                          version: row.version,
                          ...(view === "banners"
                            ? {
                                status:
                                  row.status === "published"
                                    ? "draft"
                                    : "published",
                              }
                            : {
                                published: !row.published,
                                book_ids: row.book_ids ?? [],
                              }),
                        };
                        void act(() =>
                          client.asset(view, body, Number(row.id)),
                        ).catch(() => {});
                      }}
                    >
                      Toggle publication {String(row.id)}
                    </button>
                  ) : null}
                </article>
              </RecordManager>
            );
          }}
        />
      }
      {!id ? (
        <nav>
          <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </button>{" "}
          Page {page} of {last}{" "}
          <button disabled={page >= last} onClick={() => setPage((p) => p + 1)}>
            Next
          </button>
        </nav>
      ) : null}
    </section>
  );
}
