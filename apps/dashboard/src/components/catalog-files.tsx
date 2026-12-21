"use client";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import {
  ApiError,
  request,
  type CatalogDraft,
  type CatalogUploadIntent,
} from "@books/api-client";
import { sha256 } from "@books/validation";
import { Button } from "@/components/ui/button";

type BookFile = CatalogDraft["files"][number];
const roles: Record<string, string> = {
  master: "Digital manuscript",
  print: "Print interior",
  print_cover: "Print cover",
  cover: "Main cover",
  rights: "Rights evidence",
  gallery: "Product image",
};
function errorMessage(error: unknown) {
  return error instanceof ApiError
    ? [error.message, ...Object.values(error.fields).flat()].join(" ")
    : error instanceof Error
      ? error.message
      : "Please try again.";
}
function isReady(file: BookFile) {
  return (
    file.scanning_status === "clean" && file.validation_status === "validated"
  );
}
function fileUrl(file: BookFile) {
  return `/api/seller/files/${file.id}/preview`;
}
function SelectionPreview({ files }: { files: File[] }) {
  const urls = useMemo(
    () =>
      files.map((file) =>
        file.type.startsWith("image/") ? URL.createObjectURL(file) : "",
      ),
    [files],
  );
  useEffect(
    () => () =>
      urls.forEach((url) => {
        if (url) URL.revokeObjectURL(url);
      }),
    [urls],
  );
  return (
    <div className="studio-selection">
      {files.map((file, index) => (
        <div key={`${file.name}-${index}`}>
          {urls[index] ? (
            <Image
              src={urls[index]}
              width={100}
              height={100}
              alt={file.name}
              unoptimized
            />
          ) : (
            <span className="studio-document-icon">▤</span>
          )}
          <span>{file.name}</span>
          <small>{(file.size / 1024 / 1024).toFixed(1)} MB</small>
        </div>
      ))}
    </div>
  );
}
export function CatalogFiles({
  draft,
  locked,
  onSaved,
  onError,
}: {
  draft: CatalogDraft;
  locked: boolean;
  onSaved: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const uploadDialog = useRef<HTMLDialogElement>(null);
  const previewDialog = useRef<HTMLDialogElement>(null);
  const [purpose, setPurpose] = useState("master");
  const [replace, setReplace] = useState<BookFile | null>(null);
  const [preview, setPreview] = useState<BookFile | null>(null);
  const [selected, setSelected] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const gallery = draft.files.filter((file) => file.file_role === "gallery");
  const production = draft.files.filter((file) => file.file_role !== "gallery");
  function open(kind: string, file: BookFile | null = null) {
    setPurpose(kind);
    setReplace(file);
    setSelected([]);
    setProgress("");
    uploadDialog.current?.showModal();
  }
  async function remove(file: BookFile) {
    if (
      !window.confirm(
        `Remove ${roles[file.file_role] ?? file.file_role} v${file.version} from this draft? ${["cover", "gallery"].includes(file.file_role) ? "It will be removed from the live product images immediately." : "The published book keeps its approved manuscript until the new revision is approved."}`,
      )
    )
      return;
    setBusy(true);
    try {
      await request("/api", `seller/files/${file.id}`, {
        method: "DELETE",
        body: JSON.stringify({ version: draft.version }),
      });
      await onSaved();
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const files = Array.from(form.getAll("file")) as File[];
    setBusy(true);
    let uploaded = 0;
    const scanWarnings: string[] = [];
    try {
      if (!files.length || files.some((file) => !file.size))
        throw new Error("Choose a file first.");
      if (
        purpose === "gallery" &&
        gallery.length + files.length - (replace ? 1 : 0) > 12
      )
        throw new Error("A book supports up to 12 product images.");
      let version = draft.version;
      for (const file of files) {
        const image = ["cover", "gallery"].includes(purpose);
        if (file.size > (image ? 10485760 : 104857600))
          throw new Error(
            `${file.name}: ${image ? "Images are limited to 10 MB." : "Files are limited to 100 MB."}`,
          );
        setProgress(
          `Uploading ${uploaded + 1} of ${files.length}: ${file.name}`,
        );
        const intent = await request<{ data: CatalogUploadIntent }>(
          "/api",
          "seller/files/upload-intents",
          {
            method: "POST",
            body: JSON.stringify({
              version,
              edition_id: replace?.edition_id ?? Number(form.get("edition_id")),
              kind: purpose,
              filename: file.name,
              mime: file.type,
              hash_sha256: sha256(new Uint8Array(await file.arrayBuffer())),
              size_bytes: file.size,
              alt_text: image
                ? `${String(form.get("alt_text") ?? "").trim()}${files.length > 1 ? ` — image ${uploaded + 1}` : ""}`
                : null,
              replace_file_id: replace?.id,
            }),
          },
        );
        const body = new FormData();
        body.set("file", file);
        if (replace) body.set("replace_file_id", String(replace.id));
        const result = await request<{ data: { id: number; version: number } }>(
          "/api",
          intent.data.upload_path,
          { method: "POST", body },
        );
        version = result.data.version;
        const completion = await request<{
          data: { scan_error?: string | null };
        }>("/api", `seller/files/${result.data.id}/complete`, {
          method: "POST",
        });
        if (completion.data.scan_error)
          scanWarnings.push(completion.data.scan_error);
        uploaded++;
      }
      setProgress(
        `${uploaded} ${uploaded === 1 ? "file" : "files"} uploaded. ${scanWarnings.length ? scanWarnings.join(" ") : ["cover", "gallery"].includes(purpose) ? "Images are ready. Published books show them immediately; no approval is needed." : "Scanning is in progress; refresh to check previews."}`,
      );
      setSelected([]);
      formElement.reset();
    } catch (error) {
      const text = `${errorMessage(error)}${uploaded ? ` ${uploaded} files were uploaded successfully. Select only the remaining files to retry.` : ""}`;
      setProgress(text);
      onError(text);
    } finally {
      await onSaved().catch((error) => onError(errorMessage(error)));
      setBusy(false);
    }
  }
  async function retryScan(file: BookFile) {
    setBusy(true);
    try {
      const result = await request<{ data: { scan_error?: string | null } }>(
        "/api",
        `seller/files/${file.id}/complete`,
        { method: "POST" },
      );
      onError(
        result.data.scan_error ??
          "Scan complete. Validated images are now visible on the published product.",
      );
      await onSaved();
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  function actions(file: BookFile) {
    return (
      <div className="studio-file-actions">
        {["cover", "gallery"].includes(file.file_role) &&
        !isReady(file) &&
        ["pending", "failed"].includes(file.scanning_status) ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => void retryScan(file)}
          >
            Retry scan
          </Button>
        ) : null}
        <Button
          type="button"
          variant="outline"
          disabled={!isReady(file)}
          onClick={() => {
            setPreview(file);
            previewDialog.current?.showModal();
          }}
        >
          Preview
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={locked}
          onClick={() => open(file.file_role, file)}
        >
          Edit / replace
        </Button>
        <Button
          type="button"
          variant="outline"
          className="studio-delete"
          disabled={locked}
          onClick={() => void remove(file)}
        >
          Delete
        </Button>
      </div>
    );
  }
  return (
    <fieldset className="studio-files-manager" disabled={busy}>
      <legend className="studio-sr-only">Book files and product gallery</legend>
      <div className="studio-files-heading">
        <div>
          <span className="studio-eyebrow">YOUR BOOK ASSETS</span>
          <h2>Book files</h2>
          <p>
            Preview your uploads, replace a file or remove it from this draft.
          </p>
        </div>
        <Button
          type="button"
          disabled={locked || !draft.editions.length}
          onClick={() => open("master")}
        >
          Upload a file +
        </Button>
      </div>
      {!draft.editions.length ? (
        <p className="studio-notice">
          Add an edition before uploading files or product images.
        </p>
      ) : null}
      <div className="studio-file-cards">
        {production.map((file) => (
          <article className="studio-file-card" key={file.id}>
            <div className="studio-file-art">
              {file.file_role === "cover" && isReady(file) ? (
                <Image
                  src={fileUrl(file)}
                  alt={file.alt_text ?? "Book cover"}
                  width={80}
                  height={100}
                  unoptimized
                />
              ) : (
                <span className="studio-document-icon">
                  {file.mime.startsWith("audio/") ? "♫" : "▤"}
                </span>
              )}
            </div>
            <div className="studio-file-description">
              <h3>{roles[file.file_role] ?? file.file_role}</h3>
              <p>
                {draft.editions.find(
                  (edition) => edition.id === file.edition_id,
                )?.edition_label ||
                  draft.editions.find(
                    (edition) => edition.id === file.edition_id,
                  )?.edition_format ||
                  `Edition ${file.edition_id}`}{" "}
                · Version {file.version} ·{" "}
                {(file.size / 1024 / 1024).toFixed(1)} MB
              </p>
              <span
                className={`studio-file-state ${isReady(file) ? "is-ready" : ""}`}
              >
                {file.validation_status ?? file.scanning_status}
              </span>
              {!isReady(file) ? (
                <small>
                  {file.validation_status === "rejected"
                    ? "This file was rejected. Use Edit / replace to upload a corrected file. Covers must show the full front cover, not a thin spine."
                    : "Preview becomes available after scanning. Cover and product images go live automatically. Use Retry scan if processing is stuck."}
                </small>
              ) : null}
            </div>
            {actions(file)}
          </article>
        ))}
        {!production.length ? (
          <div className="studio-empty-assets">
            <span className="studio-document-icon">▤</span>
            <h3>Bring your book to life</h3>
            <p>Add a cover, manuscript or print file to get started.</p>
          </div>
        ) : null}
      </div>
      <div className="studio-files-heading studio-gallery-heading">
        <div>
          <span className="studio-eyebrow">PRODUCT DETAIL SLIDER</span>
          <h2>
            Product images <small>{gallery.length} / 12</small>
          </h2>
          <p>
            Add real photos, back covers or inside-page previews. Images appear
            on published product pages as soon as scanning finishes. No manual
            approval is needed.
          </p>
        </div>
        <Button
          type="button"
          disabled={locked || !draft.editions.length || gallery.length >= 12}
          onClick={() => open("gallery")}
        >
          Upload images +
        </Button>
      </div>
      <div className="studio-gallery-grid">
        {gallery.map((file, index) => (
          <article className="studio-gallery-card" key={file.id}>
            {isReady(file) ? (
              <Image
                src={fileUrl(file)}
                alt={file.alt_text ?? `Product image ${index + 1}`}
                width={300}
                height={220}
                unoptimized
              />
            ) : (
              <div className="studio-gallery-pending">
                <span className="studio-document-icon">▧</span>
                <span>{file.validation_status ?? file.scanning_status}</span>
              </div>
            )}
            <div>
              <h3>{file.alt_text ?? `Product image ${index + 1}`}</h3>
              <p>
                {(file.size / 1024 / 1024).toFixed(1)} MB · v{file.version}
              </p>
              {actions(file)}
            </div>
          </article>
        ))}
      </div>
      {!gallery.length ? (
        <div className="studio-empty-assets">
          <span className="studio-document-icon">▧</span>
          <h3>Show every side of your book</h3>
          <p>
            Upload up to 12 JPG, PNG or WebP images together. Each image can be
            up to 10 MB, 300–8000 pixels on each side.
          </p>
        </div>
      ) : null}
      <dialog
        ref={uploadDialog}
        className="studio-drawer"
        aria-labelledby="book-file-upload-title"
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        <header>
          <div>
            <span className="studio-eyebrow">YOUR PUBLISHING STUDIO</span>
            <h2 id="book-file-upload-title">
              {replace
                ? "Replace uploaded file"
                : purpose === "gallery"
                  ? "Upload product images"
                  : "Upload a book file"}
            </h2>
          </div>
          <button
            type="button"
            className="studio-close"
            aria-label="Close upload drawer"
            disabled={busy}
            onClick={() => uploadDialog.current?.close()}
          >
            ×
          </button>
        </header>
        <p>
          {replace
            ? "Choose the corrected file. Your current draft file is replaced only after the new upload succeeds."
            : "Choose your files below. Keep this drawer open until the upload finishes."}
        </p>
        <form
          key={`${replace?.id ?? "new"}-${purpose}`}
          className="form studio-upload-form"
          onSubmit={(event) => void upload(event)}
        >
          <label>
            Edition
            <select
              name="edition_id"
              disabled={busy || !!replace}
              defaultValue={replace?.edition_id ?? draft.editions[0]?.id}
            >
              {draft.editions.map((edition) => (
                <option key={edition.id} value={edition.id}>
                  {edition.edition_label || edition.edition_format} · #
                  {edition.id}
                </option>
              ))}
            </select>
          </label>
          <label>
            Purpose
            <select
              name="kind"
              disabled={busy || !!replace}
              value={purpose}
              onChange={(event) => {
                setPurpose(event.target.value);
                setSelected([]);
              }}
            >
              {Object.entries(roles).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {["cover", "gallery"].includes(purpose) ? (
            <label>
              Image description
              <input
                name="alt_text"
                maxLength={220}
                defaultValue={replace?.alt_text ?? ""}
                placeholder="Describe these images for readers using screen readers"
                required
                disabled={busy}
              />
            </label>
          ) : null}
          <label className="studio-file-picker">
            {purpose === "gallery" && !replace
              ? "Choose multiple product images"
              : "Choose your file"}
            <input
              key={purpose + String(replace?.id)}
              name="file"
              type="file"
              required
              disabled={busy}
              multiple={purpose === "gallery" && !replace}
              accept={
                ["cover", "gallery"].includes(purpose)
                  ? ".jpg,.jpeg,.png,.webp"
                  : ".pdf,.epub,.mp3,.m4a,.wav,.zip"
              }
              onChange={(event) =>
                setSelected(Array.from(event.target.files ?? []))
              }
            />
            <small>
              {["cover", "gallery"].includes(purpose)
                ? "JPG, PNG, WebP · 10 MB each · minimum 300 × 300"
                : "PDF, EPUB or audio · up to 100 MB"}
            </small>
          </label>
          <SelectionPreview files={selected} />
          <Button type="submit" disabled={busy || !draft.editions.length}>
            {busy
              ? "Uploading…"
              : replace
                ? "Upload replacement"
                : "Upload securely"}
          </Button>
          {progress ? (
            <p role="status" className="studio-notice">
              {progress}
            </p>
          ) : null}
        </form>
      </dialog>
      <dialog
        ref={previewDialog}
        className="studio-preview-dialog"
        aria-labelledby="book-file-preview-title"
      >
        <header>
          <h2 id="book-file-preview-title">
            {preview ? roles[preview.file_role] : "File preview"}
          </h2>
          <Button
            type="button"
            variant="outline"
            onClick={() => previewDialog.current?.close()}
          >
            Close preview
          </Button>
        </header>
        {preview ? (
          <>
            {["cover", "gallery"].includes(preview.file_role) ? (
              <Image
                src={fileUrl(preview)}
                alt={preview.alt_text ?? "Book image"}
                width={900}
                height={900}
                className="studio-image-preview"
                unoptimized
              />
            ) : preview.mime === "application/pdf" ? (
              <iframe title="Book PDF preview" src={fileUrl(preview)} />
            ) : preview.mime.startsWith("audio/") ? (
              <audio controls src={fileUrl(preview)}>
                Your browser does not support audio previews.
              </audio>
            ) : (
              <p>
                This file type cannot be previewed in the browser. Download it
                to open with a compatible reader.
              </p>
            )}
            <a href={fileUrl(preview)} target="_blank" rel="noreferrer">
              Open / download file ↗
            </a>
          </>
        ) : null}
      </dialog>
    </fieldset>
  );
}
