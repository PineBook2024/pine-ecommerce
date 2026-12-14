import Link from "next/link";
import { records } from "@books/api-client";
import { ActionButton } from "./forms";
export function Notifications({ value }: { value: unknown }) {
  const items = records(value);
  return (
    <>
      {items.length ? (
        items.map((item) => {
          const data = (
            typeof item.data === "string" ? JSON.parse(item.data) : item.data
          ) as { title?: string; message?: string; path?: string };
          return (
            <article key={String(item.id)} className="panel">
              <span className="badge">{item.read_at ? "Read" : "New"}</span>
              <h2>{data?.title ?? "Account update"}</h2>
              <p>{data?.message}</p>
              {data?.path?.startsWith("/") ? (
                <p>
                  <Link href={data.path}>View details →</Link>
                </p>
              ) : null}
              {!item.read_at ? (
                <ActionButton
                  endpoint={"notifications/" + item.id + "/read"}
                  label="Mark as read"
                />
              ) : null}
            </article>
          );
        })
      ) : (
        <p className="muted">You’re all caught up.</p>
      )}
    </>
  );
}
