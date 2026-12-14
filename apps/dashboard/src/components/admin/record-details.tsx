"use client";
import { useRef, useState, useId, type ReactNode } from "react";
import { recordLabel, recordText, RecordStatus } from "../ui/data-table";
import { Button } from "../ui/button";
const privateKey =
  /password|secret|token|encrypted|private_storage|signature|request_hash|provider_reference/i;
export function RecordDetails({
  value,
  depth = 0,
}: {
  value: unknown;
  depth?: number;
}) {
  if (value === null || typeof value !== "object")
    return <span>{recordText(value)}</span>;
  if (depth > 4)
    return (
      <small>
        Additional nested details are available in the source record.
      </small>
    );
  const entries = Object.entries(value).filter(
    ([key]) => !privateKey.test(key),
  );
  return (
    <dl className="bh-record-details">
      {entries.map(([key, item]) => (
        <div
          key={key}
          className={item && typeof item === "object" ? "bh-detail-nested" : ""}
        >
          <dt>{recordLabel(key)}</dt>
          <dd>
            {item && typeof item === "object" ? (
              <details open={depth === 0}>
                <summary>
                  {Array.isArray(item)
                    ? `${item.length} items`
                    : "View details"}
                </summary>
                <RecordDetails value={item} depth={depth + 1} />
              </details>
            ) : /status|state|enabled|kill_switch|ready/.test(key) ? (
              <RecordStatus value={item} />
            ) : (
              recordText(item)
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
export function RecordManager({
  title,
  children,
  feedback,
}: {
  title: string;
  children: ReactNode;
  feedback?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const titleId = useId();
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          setOpen(true);
          ref.current?.showModal();
        }}
        aria-label={`Manage ${title}`}
      >
        Manage <span aria-hidden="true">↗</span>
      </Button>
      <dialog
        className="bh-record-dialog"
        ref={ref}
        aria-labelledby={titleId}
        onClose={() => setOpen(false)}
      >
        <header>
          <div>
            <small>RECORD DETAILS & ACTIONS</small>
            <h2 id={titleId}>{title}</h2>
          </div>
          <Button
            type="button"
            variant="ghost"
            onClick={() => ref.current?.close()}
            aria-label="Close record details"
          >
            ✕
          </Button>
        </header>
        <div className="bh-dialog-content">
          {open && feedback ? (
            <p role="status" className="bh-dialog-feedback">
              {feedback}
            </p>
          ) : null}
          {open ? children : null}
        </div>
      </dialog>
    </>
  );
}
