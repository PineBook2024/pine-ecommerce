"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";
import { request, ApiError } from "@books/api-client";
export type Field = {
  name: string;
  label: string;
  type?: string;
  required?: boolean;
  options?: string[];
  value?: string;
};
export function ActionForm({
  endpoint,
  fields,
  label = "Save",
  method = "POST",
  redirectTo,
  values = {},
}: {
  endpoint: string;
  fields: Field[];
  label?: string;
  method?: string;
  redirectTo?: string;
  values?: Record<string, unknown>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  return (
    <form
      method="post"
      className="form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        setMessage("");
        const fd = new FormData(e.currentTarget);
        const data: Record<string, unknown> = { ...values };
        for (const f of fields) {
          if (f.type === "checkbox") {
            data[f.name] = fd.has(f.name);
            continue;
          }
          const value = fd.get(f.name);
          if (value !== null && value !== "")
            data[f.name] =
              f.type === "number"
                ? Number(value)
                : f.type === "id-list"
                  ? String(value)
                      .split(",")
                      .map((s) => Number(s.trim()))
                      .filter((n) => Number.isInteger(n) && n > 0)
                  : value;
        }
        try {
          await request("/api", endpoint, {
            method,
            body: JSON.stringify(data),
          });
          setMessage("Saved successfully.");
          if (redirectTo) router.push(redirectTo);
          router.refresh();
        } catch (err) {
          setError(
            err instanceof ApiError
              ? [err.message, ...Object.values(err.fields).flat()].join(" ")
              : "Unable to connect. Please try again.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      {fields.map((f) => (
        <label key={f.name}>
          {f.label}
          {f.options ? (
            <select
              name={f.name}
              defaultValue={f.value ?? f.options[0]}
              required={f.required}
            >
              {f.options.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          ) : f.type === "textarea" ? (
            <textarea
              name={f.name}
              defaultValue={f.value}
              required={f.required}
            />
          ) : (
            <input
              name={f.name}
              type={f.type ?? "text"}
              defaultValue={f.value}
              required={f.required}
              autoComplete={
                f.type === "password" ? "current-password" : undefined
              }
            />
          )}
        </label>
      ))}
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="success">
          {message}
        </p>
      ) : null}
      <Button disabled={busy}>{busy ? "Working…" : label}</Button>
    </form>
  );
}
export function ActionButton({
  endpoint,
  body = {},
  label,
  method = "POST",
}: {
  endpoint: string;
  body?: Record<string, unknown>;
  label: string;
  method?: string;
}) {
  return (
    <ActionForm
      endpoint={endpoint}
      fields={[]}
      values={body}
      label={label}
      method={method}
    />
  );
}
export function UploadForm() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      method="post"
      className="form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMessage("");
        const form = new FormData(e.currentTarget);
        try {
          const intent = await request<{ data: { id: string } }>(
            "/api",
            "seller/uploads/intents",
            {
              method: "POST",
              body: JSON.stringify({
                edition_id: Number(form.get("edition_id")),
                file_role: form.get("file_role"),
              }),
            },
          );
          const data = new FormData();
          data.set("file", form.get("file")!);
          const result = await request<{
            data: { id: number; scanning_status: string };
          }>("/api", "seller/uploads/" + intent.data.id, {
            method: "POST",
            body: data,
          });
          setMessage(
            "File reference " +
              result.data.id +
              " · Scan: " +
              result.data.scanning_status,
          );
        } catch (error) {
          setMessage(error instanceof Error ? error.message : "Upload failed.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        Edition reference
        <input name="edition_id" type="number" required />
      </label>
      <label>
        File purpose
        <select name="file_role">
          <option value="master">Digital master</option>
          <option value="rights">Rights evidence</option>
          <option value="print">Print-ready file</option>
          <option value="cover">Book cover</option>
        </select>
      </label>
      <label>
        File
        <input
          name="file"
          type="file"
          required
          accept=".pdf,.epub,.mp3,.m4a,.wav,.jpg,.png,.webp"
        />
      </label>
      <Button disabled={busy}>
        {busy ? "Uploading…" : "Upload privately"}
      </Button>
      <p role="status">{message}</p>
    </form>
  );
}
