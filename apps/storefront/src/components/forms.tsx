"use client";
import {
  AnimateButton,
  AnimateInput,
  AnimateTextarea,
  AnimateSelect,
  AnimateCheckbox,
} from "@/components/ui/animated";
import { useState, useSyncExternalStore } from "react";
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
const subscribeHydration = () => () => {};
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
  const ready = useSyncExternalStore(
    subscribeHydration,
    () => true,
    () => false,
  );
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
            <AnimateSelect
              name={f.name}
              defaultValue={f.value ?? f.options[0]}
              required={f.required}
            >
              {f.options.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </AnimateSelect>
          ) : f.type === "textarea" ? (
            <AnimateTextarea
              name={f.name}
              defaultValue={f.value}
              required={f.required}
            />
          ) : f.type === "checkbox" ? (
            <AnimateCheckbox
              name={f.name}
              required={f.required}
              defaultChecked={f.value === "true" || f.value === "1"}
            />
          ) : (
            <AnimateInput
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
      <AnimateButton disabled={!ready || busy}>
        {busy ? "Working…" : label}
      </AnimateButton>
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
        <AnimateInput name="edition_id" type="number" required />
      </label>
      <label>
        File purpose
        <AnimateSelect name="file_role">
          <option value="master">Digital master</option>
          <option value="rights">Rights evidence</option>
          <option value="print">Print-ready file</option>
          <option value="cover">Book cover</option>
        </AnimateSelect>
      </label>
      <label>
        File
        <AnimateInput
          name="file"
          type="file"
          required
          accept=".pdf,.epub,.mp3,.m4a,.wav,.jpg,.png,.webp"
        />
      </label>
      <AnimateButton disabled={busy}>
        {busy ? "Uploading…" : "Upload privately"}
      </AnimateButton>
      <p role="status">{message}</p>
    </form>
  );
}
