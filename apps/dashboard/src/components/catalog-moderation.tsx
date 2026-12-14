"use client";
import { RecordTable } from "@/components/ui/data-table";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  request,
  ApiError,
  type CatalogReviewDetail,
  type CatalogSubmission,
} from "@books/api-client";
import { Button } from "@/components/ui/button";
export function ModerationWorkspace({ id }: { id?: number }) {
  const router = useRouter();
  const [detail, setDetail] = useState<CatalogReviewDetail | null>(null);
  const [rows, setRows] = useState<CatalogSubmission[]>([]);
  const [status, setStatus] = useState("submitted");
  const [format, setFormat] = useState("");
  const [seller, setSeller] = useState("");
  const [rights, setRights] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [last, setLast] = useState(1);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const load = useCallback(
    async (signal?: AbortSignal) => {
      setBusy(true);
      try {
        if (id) {
          const r = await request<{ data: CatalogReviewDetail }>(
            "/api",
            "admin/book-submissions/" + id,
            { signal },
          );
          setDetail(r.data);
        } else {
          const p = new URLSearchParams({
            status,
            page: String(page),
            per_page: "20",
            ...(format ? { format } : {}),
            ...(seller ? { seller_id: seller } : {}),
            ...(rights ? { rights_flag: rights } : {}),
            ...(from ? { from } : {}),
            ...(to ? { to } : {}),
          });
          const r = await request<{
            data: CatalogSubmission[];
            meta: { last_page: number };
          }>("/api", "admin/book-submissions?" + p, { signal });
          setRows(r.data);
          setLast(r.meta.last_page);
        }
      } catch (e) {
        if (!signal?.aborted)
          setNotice(
            e instanceof Error ? e.message : "Unable to load review queue.",
          );
      } finally {
        if (!signal?.aborted) setBusy(false);
      }
    },
    [id, status, page, format, seller, rights, from, to],
  );
  useEffect(() => {
    const c = new AbortController();
    void Promise.resolve().then(() => load(c.signal));
    return () => c.abort();
  }, [load]);
  async function decide(action: string, form: HTMLFormElement) {
    setBusy(true);
    setNotice("");
    const f = new FormData(form);
    try {
      await request("/api", "admin/book-submissions/" + id + "/" + action, {
        method: "POST",
        body: JSON.stringify({
          notes: f.get("notes"),
          reason_code: f.get("reason_code"),
          ...(action === "approve"
            ? { approved_edition_ids: f.getAll("editions").map(Number) }
            : {}),
        }),
      });
      router.push("/admin/book-approvals");
    } catch (e) {
      setNotice(
        e instanceof ApiError
          ? [e.message, ...Object.values(e.fields).flat()].join(" ")
          : e instanceof Error
            ? e.message
            : "Review failed.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="stack">
      <h1>Book moderation</h1>
      <p role="status">{busy ? "Loading  -  " : notice}</p>
      {!id ? (
        <>
          <form
            method="post"
            className="panel bar"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              setStatus(String(f.get("status")));
              setFormat(String(f.get("format")));
              setSeller(String(f.get("seller")));
              setRights(String(f.get("rights")));
              setFrom(String(f.get("from")));
              setTo(String(f.get("to")));
              setPage(1);
            }}
          >
            <label>
              Status
              <select name="status" defaultValue={status}>
                {[
                  "submitted",
                  "in_review",
                  "changes_requested",
                  "approved",
                  "rejected",
                ].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              Seller reference
              <input name="seller" type="number" min={1} />
            </label>
            <label>
              Format
              <select name="format">
                <option value="">All formats</option>
                {["epub", "pdf", "paperback", "hardcover", "audiobook"].map(
                  (f) => (
                    <option key={f}>{f}</option>
                  ),
                )}
              </select>
            </label>
            <label>
              Rights flag
              <select name="rights">
                <option value="">All declarations</option>
                <option>declared</option>
                <option>accepted</option>
                <option>expired</option>
              </select>
            </label>
            <label>
              Submitted from
              <input type="date" name="from" />
            </label>
            <label>
              Submitted to
              <input type="date" name="to" />
            </label>
            <Button>Filter queue</Button>
          </form>
          <RecordTable
            title="Book submissions"
            data={rows as unknown as Record<string, unknown>[]}
            keys={[
              "title",
              "seller_name",
              "revision_number",
              "status",
              "submitted_at",
            ]}
            renderActions={(row) => (
              <Link
                prefetch={false}
                className="bh-table-open"
                href={"/admin/book-approvals/" + row.id}
              >
                Review submission ?
              </Link>
            )}
          />
          <div className="bar">
            <Button
              disabled={page <= 1 || busy}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </Button>
            <p>
              Page {page} of {last}
            </p>
            <Button
              disabled={page >= last || busy}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </>
      ) : null}
      {id && detail ? (
        <>
          <Link prefetch={false} href="/admin/book-approvals">
            ? Review queue
          </Link>
          <h2>{detail.snapshot.book.title}</h2>
          {detail.submission.status === "submitted" ? (
            <Button
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void request(
                  "/api",
                  "admin/book-submissions/" + id + "/start-review",
                  { method: "POST" },
                )
                  .then(() => load())
                  .catch((e) =>
                    setNotice(
                      e instanceof Error
                        ? e.message
                        : "Unable to start review.",
                    ),
                  )
                  .finally(() => setBusy(false));
              }}
            >
              Start review
            </Button>
          ) : null}
          <p>
            Submission {id} - Revision {detail.submission.revision_number} -{" "}
            {detail.submission.status}
          </p>
          <p>{detail.snapshot.book.synopsis}</p>
          <p>
            Contributors:{" "}
            {detail.snapshot.contributors
              .map((c) => c.name + " (" + c.role + ")")
              .join(", ")}
          </p>
          <h3>Validation checklist</h3>
          <ul>
            {Object.entries(detail.issues).map(([key, values]) => (
              <li key={key}>
                {key}: {values.join(" ")}
              </li>
            ))}
          </ul>
          <h3>Private evidence</h3>
          <ul>
            {detail.files.map((f) => (
              <li key={f.id}>
                Edition {f.edition_id} - {f.file_role} - version {f.version} -{" "}
                {f.validation_status ?? f.scanning_status}{" "}
                {f.scanning_status === "clean" ? (
                  <a href={"/api/admin/files/" + f.id + "/download"}>
                    Download for review
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
          <h3>Rights declarations</h3>
          <ul>
            {detail.snapshot.rights.map((r, i) => (
              <li key={i}>
                Edition {r.edition_id} - {r.territory} - {r.format_right} -{" "}
                {r.valid_from} to {r.valid_until ?? "open-ended"} - {r.status}
              </li>
            ))}
          </ul>
          {["submitted", "in_review"].includes(detail.submission.status) ? (
            <form
              method="post"
              className="form panel"
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const action =
                  (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                    "value",
                  ) ?? "request-changes";
                void decide(action, form);
              }}
            >
              <h3>Edition decisions</h3>
              {detail.snapshot.editions.map((e) => (
                <label key={e.id}>
                  <input
                    type="checkbox"
                    name="editions"
                    value={e.id}
                    defaultChecked={e.status !== "disabled"}
                  />
                  {e.edition_format} - {e.edition_label ?? e.id} - ISBN{" "}
                  {e.isbn ?? "not supplied"} -{" "}
                  {Object.entries(e.specifications ?? {})
                    .map(([k, v]) => k + ": " + String(v))
                    .join(" / ")}
                </label>
              ))}
              <label>
                Reason code
                <select name="reason_code">
                  <option value="review_complete">Review complete</option>
                  <option value="metadata">Metadata correction</option>
                  <option value="files">File correction</option>
                  <option value="rights">Rights review</option>
                </select>
              </label>
              <label>
                Actionable review notes
                <textarea
                  name="notes"
                  required
                  minLength={10}
                  maxLength={4000}
                />
              </label>
              <label>
                <input type="checkbox" required />I reviewed the evidence,
                selected edition metadata and territory declarations.
              </label>
              <div className="bar">
                <Button name="action" value="approve" disabled={busy}>
                  Approve selected editions
                </Button>
                <Button
                  name="action"
                  value="request-changes"
                  disabled={busy}
                  variant="outline"
                >
                  Request changes
                </Button>
                <Button
                  name="action"
                  value="reject"
                  disabled={busy}
                  variant="outline"
                >
                  Reject revision
                </Button>
              </div>
            </form>
          ) : null}
          <h3>Decision history</h3>
          {detail.reviews.map((r) => (
            <article className="panel" key={r.id}>
              <p>
                {r.decision}: {r.reason_code}
              </p>
              <p>{r.notes}</p>
            </article>
          ))}
          {detail.submission.status === "approved" ? (
            <form
              method="post"
              className="form panel"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                setBusy(true);
                void request(
                  "/api",
                  "admin/listings/" + detail.submission.listing_id + "/suspend",
                  {
                    method: "POST",
                    body: JSON.stringify({ reason: f.get("reason") }),
                  },
                )
                  .then(() =>
                    setNotice(
                      "Listing suspended and removed from public reads.",
                    ),
                  )
                  .catch((e) =>
                    setNotice(
                      e instanceof Error ? e.message : "Suspension failed.",
                    ),
                  )
                  .finally(() => setBusy(false));
              }}
            >
              <label>
                Suspension reason
                <textarea name="reason" required minLength={10} />
              </label>
              <Button disabled={busy}>Suspend listing</Button>
            </form>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
