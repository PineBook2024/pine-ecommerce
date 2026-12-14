import Link from "next/link";
import { ActionForm } from "./forms";
import { Records } from "./records";
import { records } from "@books/api-client";
export function PortalTools({
  view,
  id,
  value,
}: {
  view: string;
  id?: string;
  value: unknown;
}) {
  const listing = value as {
    book?: { title: string; synopsis: string };
    rights?: unknown;
    files?: {
      id: number;
      edition_id: number;
      file_role: string;
      scanning_status: string;
    }[];
  };
  return (
    <>
      {view === "customers" && id ? (
        <section className="panel">
          <h2>Manage account access</h2>
          <ActionForm
            endpoint={"admin/users/" + id + "/role"}
            fields={[
              {
                name: "role",
                label: "Role",
                options: [
                  "customer",
                  "moderator",
                  "finance_admin",
                  "super_admin",
                  "content_editor",
                  "content_publisher",
                  "marketing_manager",
                  "analyst",
                  "security_admin",
                ],
              },
              {
                name: "password",
                label: "Confirm your password",
                type: "password",
                required: true,
              },
            ]}
            label="Change role and revoke sessions"
          />
        </section>
      ) : null}
      {view === "reviews"
        ? records(value).map((review) => (
            <section className="panel" key={String(review.id)}>
              <h2>Review · {String(review.stars)} / 5</h2>
              <p>{String(review.review)}</p>
              <ActionForm
                endpoint={"admin/reviews/" + review.id + "/moderate"}
                fields={[
                  {
                    name: "moderation_status",
                    label: "Decision",
                    options: ["approved", "rejected"],
                  },
                ]}
                label="Moderate review"
              />
            </section>
          ))
        : null}
      {view === "commissions" ? (
        <section className="panel">
          <h2>New commission rule</h2>
          <p>
            Basis: item subtotal after discounts, before tax and shipping. One
            percent equals 100 basis points. Existing order allocations remain
            unchanged.
          </p>
          <ActionForm
            endpoint="admin/commissions"
            fields={[
              {
                name: "seller_id",
                label: "Seller reference (leave blank for all)",
                type: "number",
              },
              { name: "format", label: "Format (leave blank for all)" },
              {
                name: "rate_bps",
                label: "Commission basis points",
                type: "number",
                required: true,
              },
              {
                name: "effective_from",
                label: "Effective from",
                type: "datetime-local",
                required: true,
              },
            ]}
          />
        </section>
      ) : null}
      {view === "reconciliations" ? (
        <section className="panel">
          <h2>Reconcile a statement</h2>
          <p>
            Compare a sandbox daily net statement against recorded captures and
            completed refunds in one currency.
          </p>
          <ActionForm
            endpoint="admin/reconciliations"
            values={{ provider: "sandbox" }}
            fields={[
              {
                name: "period",
                label: "Statement date",
                type: "date",
                required: true,
              },
              { name: "currency", label: "Currency", options: ["USD", "CAD"] },
              {
                name: "statement_net",
                label: "Statement net amount",
                required: true,
              },
            ]}
            label="Reconcile"
          />
        </section>
      ) : null}
      {view === "cms" ? (
        <>
          <section className="panel">
            <h2>Create a banner</h2>
            <ActionForm
              endpoint="admin/banners"
              fields={[
                { name: "title", label: "Title", required: true },
                {
                  name: "image_url",
                  label: "Image HTTPS URL",
                  type: "url",
                  required: true,
                },
                { name: "href", label: "Destination path", required: true },
                {
                  name: "starts_at",
                  label: "Starts at",
                  type: "datetime-local",
                  required: true,
                },
                { name: "ends_at", label: "Ends at", type: "datetime-local" },
                {
                  name: "status",
                  label: "Status",
                  options: ["draft", "published"],
                },
              ]}
            />
          </section>
          <section className="panel">
            <h2>Create a collection</h2>
            <ActionForm
              endpoint="admin/collections"
              fields={[
                { name: "slug", label: "Collection URL name", required: true },
                { name: "title", label: "Title", required: true },
                { name: "description", label: "Description", type: "textarea" },
                {
                  name: "book_ids",
                  label: "Book references (comma separated)",
                  type: "id-list",
                  required: true,
                },
                {
                  name: "published",
                  label: "Publish collection",
                  type: "checkbox",
                },
              ]}
              label="Save collection"
            />
          </section>
        </>
      ) : null}
      {view === "book-approvals" && id ? (
        <section className="panel">
          <h2>{listing.book?.title}</h2>
          <p>{listing.book?.synopsis}</p>
          <h3>Territory rights</h3>
          <Records value={listing.rights} />
          <h3>Private evidence and masters</h3>
          {listing.files?.map((file) => (
            <div className="panel" key={file.id}>
              <p>
                Edition {file.edition_id} · {file.file_role} ·{" "}
                {file.scanning_status}
              </p>
              {file.scanning_status === "clean" ? (
                <Link
                  href={"/api/admin/files/" + file.id + "/download"}
                  prefetch={false}
                >
                  Download for review
                </Link>
              ) : null}
            </div>
          ))}
          <ActionForm
            endpoint={"admin/listings/" + id + "/approve"}
            fields={[
              {
                name: "decision",
                label: "Decision",
                options: ["approved", "returned", "rejected"],
              },
              {
                name: "notes",
                label: "Review notes",
                type: "textarea",
                required: true,
              },
            ]}
          />
        </section>
      ) : null}
      {view === "settings" ? (
        <section className="panel">
          <h2>Team access</h2>
          <p>
            Changes require another privileged administrator and revoke the
            affected account’s active tokens.
          </p>
          <p>Open a customer record to manage its access.</p>
        </section>
      ) : null}
    </>
  );
}
