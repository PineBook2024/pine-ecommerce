"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  request,
  ApiError,
  type CatalogDraft,
  type CatalogEditionDraft,
  type CatalogReview,
  type CatalogValidation,
} from "@books/api-client";
import { CatalogFiles } from "@/components/catalog-files";
import { ActionForm } from "@/components/forms";
import { Button } from "@/components/ui/button";
import "./catalog-studio.css";
const workflow = [
  ["metadata", "Book details", "Title, story & contributors"],
  ["editions", "Editions", "Formats & specifications"],
  ["files", "Book files", "Cover & manuscript"],
  ["rights", "Rights", "Territories & permissions"],
  ["review", "Review", "Check & submit"],
];
const formats = ["epub", "pdf", "paperback", "hardcover", "audiobook"];
const languages = [
  "en",
  "fr",
  "es",
  "de",
  "it",
  "pt",
  "ur",
  "ar",
  "hi",
  "zh",
  "ja",
];
const message = (error: unknown) =>
  error instanceof ApiError
    ? [error.message, ...Object.values(error.fields).flat()].join(" ")
    : error instanceof Error
      ? error.message
      : "Please try again.";
type Save = (
  path: string,
  input: Record<string, unknown>,
  method?: string,
) => Promise<void>;
export function CatalogEditor({ id }: { id: number }) {
  const [draft, setDraft] = useState<CatalogDraft | null>(null);
  const [validation, setValidation] = useState<CatalogValidation | null>(null);
  const [reviews, setReviews] = useState<CatalogReview[]>([]);
  const [categories, setCategories] = useState<{ id: number; name: string }[]>(
    [],
  );
  const [publishers, setPublishers] = useState<{ id: number; name: string }[]>(
    [],
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState("metadata");
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const [d, v, r, options] = await Promise.all([
        request<{ data: CatalogDraft }>("/api", "seller/books/" + id, {
          signal,
        }),
        request<{ data: CatalogValidation }>(
          "/api",
          "seller/books/" + id + "/validation",
          { signal },
        ),
        request<{ data: CatalogReview[] }>(
          "/api",
          "seller/books/" + id + "/reviews",
          { signal },
        ),
        request<{
          data: {
            categories: { id: number; name: string }[];
            publishers: { id: number; name: string }[];
          };
        }>("/api", "seller/catalog-options", { signal }),
      ]);
      setDraft(d.data);
      setValidation(v.data);
      setReviews(r.data);
      setCategories(options.data.categories);
      setPublishers(options.data.publishers);
    },
    [id],
  );
  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve()
      .then(() => load(controller.signal))
      .catch((error) => {
        if (!controller.signal.aborted) setNotice(message(error));
      });
    return () => controller.abort();
  }, [load]);
  useEffect(() => {
    if (
      tab !== "files" ||
      !draft?.files.some(
        (file) =>
          ["cover", "gallery"].includes(file.file_role) &&
          file.scanning_status === "pending",
      )
    )
      return;
    const controller = new AbortController();
    const timer = setInterval(() => {
      void request<{ data: CatalogDraft }>("/api", "seller/books/" + id, {
        signal: controller.signal,
      })
        .then((result) => setDraft(result.data))
        .catch(() => undefined);
    }, 5000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [tab, draft?.files, id]);
  const save: Save = async (path, input, method = "POST") => {
    setBusy(true);
    setNotice("");
    try {
      await request("/api", path, {
        method,
        body: JSON.stringify({ ...input, version: draft?.version }),
      });
      await load();
      setNotice("Saved successfully.");
    } catch (error) {
      setNotice(message(error));
      if (error instanceof ApiError && error.status === 409)
        await load().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };
  if (!draft)
    return (
      <section>
        <p role="status">{notice || "Loading your draft  -  "}</p>
        <Link href="/seller/books">Back to books</Link>
      </section>
    );
  const locked = ["submitted", "in_review", "suspended", "archived"].includes(
    draft.status,
  );
  return (
    <section className="book-studio">
      <Link className="studio-back" href="/seller/books">
        ← Book library
      </Link>
      <header className="studio-header">
        <div>
          <span className="studio-eyebrow">AUTHOR & PUBLISHER STUDIO</span>
          <h1>{draft.book.title}</h1>
        </div>
        <div className="studio-status">
          <span>{draft.status.replaceAll("_", " ")}</span>
          <p>
            Revision {draft.revision_number} - {draft.status}{" "}
            {draft.active_revision_id &&
            !["suspended", "archived"].includes(draft.status)
              ? "  -   An approved version remains published"
              : "  -   Not published"}
          </p>
        </div>
      </header>
      <div className="studio-workspace">
        <nav aria-label="Book workflow" className="studio-steps">
          {workflow.map(([t, label, hint], index) => (
            <button
              type="button"
              key={t}
              aria-current={tab === t ? "step" : undefined}
              onClick={() => setTab(t)}
            >
              <span className="studio-step-number">0{index + 1}</span>
              <span>
                <strong>{label}</strong>
                <small>{hint}</small>
              </span>
            </button>
          ))}
        </nav>
        <div className="studio-workspace-main">
          {notice ? (
            <p className="studio-notice" role="status" aria-live="polite">
              {notice}
            </p>
          ) : null}
          <div className="studio-section-heading">
            <div>
              <span className="studio-eyebrow">
                STEP {workflow.findIndex(([t]) => t === tab) + 1} OF 5
              </span>
              <h2>{workflow.find(([t]) => t === tab)?.[1]}</h2>
            </div>
            <p>
              {tab === "files"
                ? "Cover and product images go live after scanning. No manual approval needed."
                : "Changes stay private until your book is approved."}
            </p>
          </div>
          {locked ? (
            <p className="studio-notice">
              Editing is locked until review is complete.
            </p>
          ) : null}
          <fieldset
            disabled={busy || (locked && tab !== "files")}
            className="studio-content"
          >
            <legend className="studio-sr-only">
              {locked
                ? "Editing is locked until review is complete"
                : "Edit your working revision"}
            </legend>
            {tab === "metadata" ? (
              <MetadataForm
                key={draft.version}
                draft={draft}
                categories={categories}
                publishers={publishers}
                save={save}
              />
            ) : null}
            {tab === "editions" ? (
              <>
                <h2>Independent formats</h2>
                {draft.editions.map((e) => (
                  <EditionForm
                    key={e.id + ":" + draft.version}
                    draft={draft}
                    edition={e}
                    save={save}
                  />
                ))}
                <EditionForm
                  key={"new:" + draft.version}
                  draft={draft}
                  save={save}
                />
                <p>
                  POD feasibility remains pending provider validation. No
                  provider submission occurs here.
                </p>
              </>
            ) : null}
            {tab === "files" ? (
              <CatalogFiles
                draft={draft}
                locked={locked}
                onSaved={load}
                onError={setNotice}
              />
            ) : null}
            {tab === "rights" ? (
              <>
                <h2>Territory and format declarations</h2>
                <p>
                  A declaration records your attestation for human review; it
                  does not establish legal ownership.
                </p>
                <RightsForm draft={draft} save={save} />
                <ul>
                  {draft.rights.map((r, i) => (
                    <li key={i}>
                      Edition {r.edition_id} - {r.territory} - {r.format_right}{" "}
                      - {r.status} - {r.valid_from} to{" "}
                      {r.valid_until ?? "open-ended"}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {tab === "review" ? (
              <>
                <h2>Submission checklist</h2>
                {validation?.valid ? (
                  <p>
                    All local checks passed. Your files and declarations still
                    require independent review.
                  </p>
                ) : (
                  <ul>
                    {Object.entries(validation?.issues ?? {}).map(
                      ([key, values]) => (
                        <li key={key}>
                          {key}: {values.join(" ")}
                        </li>
                      ),
                    )}
                  </ul>
                )}
                <h3>Revision preview</h3>
                <p>
                  {draft.book.title} - {draft.book.language}
                </p>
                <p>{draft.book.synopsis}</p>
                <p>{draft.editions.map((e) => e.edition_format).join(", ")}</p>
                <Button
                  disabled={!validation?.valid}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Submit this revision and lock it for review?",
                      )
                    )
                      void save("seller/books/" + id + "/submit", {});
                  }}
                >
                  Submit revision for review
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    if (
                      window.confirm(
                        "Archive this listing and remove it from the public catalog?",
                      )
                    )
                      void save("seller/books/" + id, {}, "DELETE");
                  }}
                >
                  Archive listing
                </Button>
              </>
            ) : null}
          </fieldset>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              void load().catch((error) => setNotice(message(error)));
            }}
          >
            Refresh file and review status
          </Button>
          {draft.editions.some((e) => e.has_existing_prices) ? (
            <details className="panel">
              <summary>Existing price tools</summary>
              <p>
                Price changes now require moderation.{" "}
                <Link href={"/seller/books/" + id + "/pricing"}>
                  Open full pricing and history
                </Link>
              </p>
              {draft.editions
                .filter((e) => e.has_existing_prices)
                .map((e) => (
                  <ActionForm
                    key={e.id + ":" + e.price_version}
                    endpoint={"seller/skus/" + e.sku_id + "/prices"}
                    method="PATCH"
                    values={{ version: e.price_version }}
                    fields={[
                      {
                        name: "currency",
                        label: "Currency",
                        options: ["USD", "CAD"],
                      },
                      { name: "amount", label: "Price", required: true },
                      {
                        name: "reason",
                        label: "Price change reason",
                        required: true,
                      },
                    ]}
                    label="Submit price for approval"
                  />
                ))}
            </details>
          ) : null}
          <div className="studio-history">
            <span className="studio-eyebrow">YOUR PUBLISHING JOURNEY</span>
            <h2>Review history</h2>
            {reviews.length ? (
              reviews.map((r) => (
                <article className="panel" key={r.id}>
                  <h3>
                    {r.decision} - Revision {r.revision_number}
                  </h3>
                  <p>
                    {r.reason_code}: {r.notes}
                  </p>
                  <p>{r.decided_at}</p>
                </article>
              ))
            ) : (
              <p className="studio-empty">
                Your review history will appear here after your first
                submission.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
function MetadataForm({
  draft,
  categories,
  publishers,
  save,
}: {
  draft: CatalogDraft;
  categories: { id: number; name: string }[];
  publishers: { id: number; name: string }[];
  save: Save;
}) {
  const [count, setCount] = useState(Math.max(1, draft.contributors.length));
  return (
    <form
      method="post"
      className="form"
      onSubmit={(event) => {
        event.preventDefault();
        const f = new FormData(event.currentTarget);
        void save(
          "seller/books/" + draft.id,
          {
            title: f.get("title"),
            subtitle: f.get("subtitle"),
            synopsis: f.get("synopsis"),
            language: f.get("language"),
            publisher_id: f.get("publisher")
              ? Number(f.get("publisher"))
              : null,
            category_ids: f.getAll("categories").filter(Boolean).map(Number),
            contributors: f
              .getAll("contributor")
              .map((name, i) => ({
                name: String(name).trim(),
                role: f.getAll("role")[i],
              }))
              .filter((c) => c.name),
          },
          "PATCH",
        );
      }}
    >
      <label>
        Title
        <input
          name="title"
          required
          maxLength={200}
          defaultValue={draft.book.title}
        />
      </label>
      <label>
        Subtitle
        <input
          name="subtitle"
          maxLength={200}
          defaultValue={draft.book.subtitle ?? ""}
        />
      </label>
      <label>
        Synopsis
        <textarea
          name="synopsis"
          required
          maxLength={20000}
          defaultValue={draft.book.synopsis}
        />
      </label>
      <label>
        Language
        <select name="language" defaultValue={draft.book.language}>
          {languages.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      </label>
      <label>
        Publisher attribution
        <select name="publisher" defaultValue={draft.book.publisher_id ?? ""}>
          <option value="">Self-published / no publisher</option>
          {publishers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Category
        <select
          name="categories"
          defaultValue={String(draft.category_ids[0] ?? "")}
        >
          <option value="">Select a category</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <h3>Contributors</h3>
      {Array.from({ length: count }, (_, i) => (
        <div className="studio-contributor" key={i}>
          <label>
            Contributor {i + 1}
            <input
              name="contributor"
              defaultValue={draft.contributors[i]?.name ?? ""}
            />
          </label>
          <label>
            Role {i + 1}
            <select
              name="role"
              defaultValue={draft.contributors[i]?.role ?? "author"}
            >
              {[
                "author",
                "editor",
                "translator",
                "narrator",
                "illustrator",
              ].map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        onClick={() => setCount((n) => Math.min(30, n + 1))}
      >
        Add contributor
      </Button>
      <Button>Save metadata</Button>
    </form>
  );
}
function EditionForm({
  draft,
  edition,
  save,
}: {
  draft: CatalogDraft;
  edition?: CatalogEditionDraft;
  save: Save;
}) {
  const [format, setFormat] = useState(edition?.edition_format ?? "pdf");
  const print = ["paperback", "hardcover"].includes(format);
  return (
    <form
      method="post"
      className="form panel"
      onSubmit={(event) => {
        event.preventDefault();
        const f = new FormData(event.currentTarget);
        const metadata: Record<string, string | number> = {};
        for (const k of print
          ? ["trim_width_mm", "trim_height_mm", "page_count", "binding"]
          : format === "audiobook"
            ? ["duration_seconds", "chapter_count"]
            : [])
          if (f.get(k))
            metadata[k] = k === "binding" ? String(f.get(k)) : Number(f.get(k));
        void save(
          edition
            ? "seller/editions/" + edition.id
            : "seller/books/" + draft.id + "/editions",
          {
            format,
            edition_label: f.get("edition_label"),
            language: f.get("language"),
            isbn: f.get("isbn") || null,
            publication_date: f.get("publication_date") || null,
            format_metadata: metadata,
            ...(edition ? { status: f.get("status") } : {}),
          },
          edition ? "PATCH" : "POST",
        );
      }}
    >
      <h3>
        {edition
          ? "Edit " + edition.edition_format + "   -   " + edition.id
          : "Add a format"}
      </h3>
      <label>
        Format
        <select
          value={format}
          disabled={!!edition}
          onChange={(e) =>
            setFormat(e.target.value as CatalogEditionDraft["edition_format"])
          }
        >
          {formats.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      </label>
      <label>
        Edition label
        <input
          name="edition_label"
          defaultValue={edition?.edition_label ?? ""}
        />
      </label>
      <label>
        Language
        <select
          name="language"
          defaultValue={edition?.language ?? draft.book.language}
        >
          {languages.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      </label>
      <label>
        ISBN (optional)
        <input name="isbn" defaultValue={edition?.isbn ?? ""} />
      </label>
      <label>
        Publication date
        <input
          name="publication_date"
          type="date"
          defaultValue={edition?.publication_date ?? ""}
        />
      </label>
      {print
        ? ["trim_width_mm", "trim_height_mm", "page_count"].map((k) => (
            <label key={k}>
              {k.replaceAll("_", " ")}
              <input
                name={k}
                type="number"
                min={1}
                defaultValue={String(edition?.specifications?.[k] ?? "")}
              />
            </label>
          ))
        : null}
      {print ? (
        <label>
          Binding
          <select
            name="binding"
            defaultValue={String(
              edition?.specifications?.binding ??
                (format === "hardcover" ? "casebound" : "perfect_bound"),
            )}
          >
            <option value="perfect_bound">Perfect bound</option>
            <option value="casebound">Casebound</option>
          </select>
        </label>
      ) : null}
      {format === "audiobook"
        ? ["duration_seconds", "chapter_count"].map((k) => (
            <label key={k}>
              {k.replaceAll("_", " ")}
              <input
                name={k}
                type="number"
                min={1}
                defaultValue={String(edition?.specifications?.[k] ?? "")}
              />
            </label>
          ))
        : null}
      {edition ? (
        <label>
          Availability in this revision
          <select
            name="status"
            defaultValue={edition.status === "disabled" ? "disabled" : "draft"}
          >
            <option value="draft">Include for review</option>
            <option value="disabled">Disable</option>
          </select>
        </label>
      ) : null}
      <Button>{edition ? "Save edition" : "Add edition"}</Button>
    </form>
  );
}
function RightsForm({ draft, save }: { draft: CatalogDraft; save: Save }) {
  return (
    <form
      method="post"
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void save("seller/books/" + draft.id + "/rights", {
          edition_id: Number(f.get("edition_id")),
          territory: f.get("territory"),
          valid_from: f.get("valid_from"),
          valid_until: f.get("valid_until") || null,
          declaration_version: "catalog-v1",
          attested: f.has("attested"),
        });
      }}
    >
      <label>
        Edition
        <select name="edition_id" required>
          {draft.editions.map((e) => (
            <option key={e.id} value={e.id}>
              {e.edition_format} - {e.edition_label ?? e.id}
            </option>
          ))}
        </select>
      </label>
      <label>
        Territory
        <select name="territory">
          <option>US</option>
          <option>CA</option>
        </select>
      </label>
      <label>
        Effective date
        <input name="valid_from" type="date" required />
      </label>
      <label>
        Expiry (optional)
        <input name="valid_until" type="date" />
      </label>
      <label>
        <input name="attested" type="checkbox" required />I am authorized to
        distribute this edition format in this territory.
      </label>
      <Button>Record declaration</Button>
    </form>
  );
}
export function NewCatalogBook() {
  const router = useRouter();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      method="post"
      className="form studio-create-form"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        void request<{ data: CatalogDraft }>("/api", "seller/books", {
          method: "POST",
          body: JSON.stringify({
            title: f.get("title"),
            author: f.get("author"),
            synopsis: f.get("synopsis"),
            language: "en",
          }),
        })
          .then((r) => router.push("/seller/books/" + r.data.id))
          .catch((error) => setNotice(message(error)))
          .finally(() => setBusy(false));
      }}
    >
      <label>
        Title
        <input
          name="title"
          required
          maxLength={200}
          placeholder="Give your book a memorable title"
        />
      </label>
      <label>
        Author
        <input
          name="author"
          required
          maxLength={120}
          placeholder="Author name or pen name"
        />
      </label>
      <label>
        Synopsis
        <textarea
          name="synopsis"
          required
          maxLength={20000}
          rows={6}
          placeholder="Introduce your story. What will readers discover inside?"
        />
      </label>
      <div className="studio-create-actions">
        <p>Your draft is private. You can edit everything before submitting.</p>
        <Button disabled={busy}>
          {busy ? "Creating your draft…" : "Create book draft →"}
        </Button>
      </div>
      {notice ? (
        <p className="studio-notice" role="alert">
          {notice}
        </p>
      ) : null}
    </form>
  );
}
