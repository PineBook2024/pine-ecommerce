import { AdminCategories } from "@/components/admin/categories";
import {
  AdvancedReport,
  OperationsWorkspace,
} from "@/features/operations/components";
import { SellerFinance, AdminFinance } from "@/features/finance/components";
import { CommerceWorkspace } from "@/components/commerce-workspace";
import { FulfillmentWorkspace } from "@/components/fulfillment-workspace";
import { PricingWorkspace } from "@/components/pricing-workspace";
import { CatalogEditor } from "@/components/catalog-editor";
import { ModerationWorkspace } from "@/components/catalog-moderation";
import { SalesChart, type SalesData } from "@/components/sales-chart";
import { PortalTools } from "@/components/portal-tools";
import { api } from "@/lib/session";
import { Records } from "@/components/records";
import { ActionForm, UploadForm, ActionButton } from "@/components/forms";
import { records, type RecordData } from "@books/api-client";
import { notFound } from "next/navigation";
import Link from "next/link";
import { AdminOverview } from "@/components/admin/overview";
import { AdminSettings } from "@/components/admin/settings";
import { SellerOverview } from "@/components/seller/overview";
import { SellerSettings } from "@/components/seller/settings";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ portal: string; section?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { portal, section = [] } = await params;
  const [view = "dashboard", id] = section;
  const admin = portal === "admin";
  if (admin && view === "categories") return <AdminCategories />;
  if (!admin && view === "settings") return <SellerSettings />;
  if (!admin && view === "dashboard")
    return <SellerOverview query={await searchParams} />;
  if (admin && view === "settings") return <AdminSettings />;
  if (admin && view === "dashboard")
    return <AdminOverview query={await searchParams} />;
  if ((admin && view === "reports") || (!admin && view === "analytics")) {
    const selected = !admin
      ? (await api<{ data: { seller: { id: number } } }>("seller/dashboard"))
          .data.seller.id
      : "platform";
    return (
      <AdvancedReport
        key={`${portal}:${selected}`}
        scope={admin ? "admin" : "seller"}
      />
    );
  }
  if (
    admin &&
    [
      "cms",
      "banners",
      "collections",
      "marketing",
      "monitoring",
      "audit-logs",
      "request-events",
    ].includes(view)
  )
    return (
      <OperationsWorkspace
        key={`${view}:${id ?? "list"}`}
        view={view}
        id={id ? Number(id) : undefined}
      />
    );
  if (
    admin &&
    [
      "finance",
      "commissions",
      "ledger",
      "payouts",
      "payout-batches",
      "reconciliation",
      "reconciliations",
      "adjustments",
      "disputes",
      "balance-holds",
      "finance-exceptions",
    ].includes(view)
  )
    return (
      <AdminFinance
        key={`${view}:${id ?? "list"}`}
        view={view}
        id={id ? Number(id) : undefined}
      />
    );
  if (
    !admin &&
    ["earnings", "payouts", "statements", "disputes"].includes(view)
  ) {
    const context = await api<{ data: { seller: { id: number } } }>(
      "seller/dashboard",
    );
    return (
      <SellerFinance
        key={`${context.data.seller.id}:${view}:${id ?? "list"}`}
        view={view}
        id={id ? Number(id) : undefined}
      />
    );
  }
  if (
    (admin &&
      ["pod-fulfillment", "fulfillment-exceptions", "shipments"].includes(
        view,
      )) ||
    (!admin && view === "pod-products")
  )
    return (
      <FulfillmentWorkspace
        key={`${portal}:${view}:${id ?? "list"}`}
        view={view}
        id={id ? Number(id) : undefined}
        seller={!admin}
      />
    );
  if (
    view === "orders" ||
    (admin &&
      [
        "payments",
        "refunds",
        "checkout-exceptions",
        "commerce-settings",
      ].includes(view))
  )
    return (
      <CommerceWorkspace
        scope={admin ? "admin" : "seller"}
        view={view}
        id={id ? Number(id) : undefined}
      />
    );
  if (view === "pricing") return <PricingWorkspace admin={admin} />;
  if (!admin && view === "books" && id && section[2] === "pricing") {
    const draft = await api<{ data: { book: { id: number } } }>(
      "seller/books/" + id,
    );
    return <PricingWorkspace bookId={draft.data.book.id} />;
  }
  if (!admin && view === "books" && id && id !== "create")
    return <CatalogEditor id={Number(id)} />;
  if (admin && view === "book-approvals")
    return <ModerationWorkspace id={id ? Number(id) : undefined} />;
  const map: Record<string, string> = admin
    ? {
        "book-approvals": "listings/pending",
        "audit-logs": "audit-events",
        reports: "reports",
        settings: "dashboard",
      }
    : {
        editions: "books",
        pricing: "books",
        files: "books",
        settings: "dashboard",
      };
  const endpoint = map[view] ?? view;
  const allowed = admin
    ? [
        "dashboard",
        "seller-applications",
        "sellers",
        "book-approvals",
        "catalog",
        "orders",
        "payments",
        "payouts",
        "refunds",
        "commissions",
        "reviews",
        "pod-fulfillment",
        "customers",
        "cms",
        "promotions",
        "reports",
        "reconciliations",
        "ledger",
        "audit-logs",
        "support",
        "settings",
      ]
    : [
        "dashboard",
        "books",
        "editions",
        "pricing",
        "files",
        "orders",
        "earnings",
        "payouts",
        "analytics",
        "settings",
      ];
  if (!allowed.includes(view)) notFound();
  let value: unknown;
  try {
    value = (
      await api<{ data: unknown }>(
        portal +
          "/" +
          (view === "book-approvals" && id ? "listings/" + id : endpoint) +
          ((view === "books" ||
            view === "customers" ||
            (!admin && view === "orders")) &&
          id
            ? "/" + id
            : ""),
      )
    ).data;
  } catch {
    return (
      <>
        <h1>{view.replaceAll("-", " ")}</h1>
        <p className="notice">
          This section requires additional permissions or is temporarily
          unavailable.
        </p>
      </>
    );
  }
  let analytics: SalesData | null = null;
  if (["dashboard", "reports", "analytics"].includes(view)) {
    try {
      analytics = (
        await api<{ data: SalesData }>(
          portal + (admin ? "/reports" : "/analytics"),
        )
      ).data;
    } catch {}
  }
  const rows = records(value);
  const listing = value as {
    book?: { title: string; synopsis: string };
    editions?: RecordData[];
  };
  return (
    <>
      <span className="eyebrow">
        {admin ? "Marketplace operations" : "Your publishing workspace"}
      </span>
      <div className="bar">
        <h1 style={{ fontSize: 42 }}>{view.replaceAll("-", " ")}</h1>
        {!admin && view === "books" && !id ? (
          <Link className="button" href="/seller/books/create">
            New book +
          </Link>
        ) : null}
      </div>
      {view === "dashboard" ||
      view === "analytics" ||
      view === "earnings" ||
      view === "reports" ? (
        <>
          <div className="notice">
            Development environment. Live payments and POD are disabled. Seller
            funds remain pending until payout policy approval.
          </div>
          <Records value={value} />
          {analytics ? <SalesChart data={analytics} /> : null}
        </>
      ) : (
        <Records
          value={value}
          linkField={!admin && view === "orders" ? "order_id" : "id"}
          linkPrefix={
            !admin &&
            ["books", "pricing", "editions", "files"].includes(view) &&
            !id
              ? "/seller/books/"
              : admin && view === "book-approvals" && !id
                ? "/admin/book-approvals/"
                : admin && view === "customers" && !id
                  ? "/admin/customers/"
                  : !admin && view === "orders" && !id
                    ? "/seller/orders/"
                    : undefined
          }
        />
      )}
      {!admin && view === "orders" && id ? (
        <Records value={(value as { items?: unknown }).items} />
      ) : null}
      {!admin && view === "books" && id && listing.book ? (
        <>
          <section className="panel">
            <h2>Edit your book</h2>
            <p className="muted">
              Editing metadata returns the title to draft for review.
            </p>
            <ActionForm
              endpoint={"seller/books/" + id}
              method="PATCH"
              fields={[
                {
                  name: "title",
                  label: "Title",
                  value: listing.book.title,
                  required: true,
                },
                {
                  name: "synopsis",
                  label: "Synopsis",
                  type: "textarea",
                  value: listing.book.synopsis,
                  required: true,
                },
              ]}
            />
          </section>
          <section className="panel">
            <h2>Editions & prices</h2>
            <Records value={listing.editions} />
            {listing.editions?.map((sku) => (
              <div className="panel" key={String(sku.id)}>
                <h3>
                  {String(sku.edition_format).toUpperCase()} · Edition{" "}
                  {String(sku.edition_id)}
                </h3>
                <ActionForm
                  endpoint={"seller/skus/" + sku.id + "/prices"}
                  method="PATCH"
                  values={{ version: sku.price_version }}
                  fields={[
                    {
                      name: "currency",
                      label: "Currency",
                      options: ["USD", "CAD"],
                    },
                    { name: "amount", label: "Price", required: true },
                  ]}
                  label="Update price"
                />
              </div>
            ))}
          </section>
          <div className="panel">
            <h2>Add an edition</h2>
            <ActionForm
              endpoint="seller/editions"
              values={{ listing_id: Number(id) }}
              fields={[
                {
                  name: "edition_format",
                  label: "Format",
                  options: [
                    "epub",
                    "pdf",
                    "paperback",
                    "hardcover",
                    "audiobook",
                  ],
                },
                { name: "isbn", label: "ISBN (optional)" },
              ]}
            />
          </div>
          <section className="panel">
            <h2>Private files</h2>
            <UploadForm />
          </section>
          <section className="panel">
            <h2>Rights & territories</h2>
            <ActionForm
              endpoint={"seller/books/" + id + "/rights"}
              fields={[
                {
                  name: "edition_id",
                  label: "Edition reference",
                  type: "number",
                  required: true,
                },
                {
                  name: "territory",
                  label: "Territory",
                  options: ["US", "CA"],
                },
                {
                  name: "valid_from",
                  label: "Rights start date",
                  type: "date",
                  required: true,
                },
                { name: "valid_until", label: "Rights end date", type: "date" },
                {
                  name: "evidence_file_id",
                  label: "Scanned rights evidence reference",
                  type: "number",
                  required: true,
                },
              ]}
            />
          </section>
          <ActionButton
            endpoint={"seller/books/" + id + "/submit"}
            label="Submit for review"
          />
        </>
      ) : null}
      {admin && (view === "sellers" || view === "book-approvals")
        ? rows.map((row) => (
            <section className="panel" key={String(row.id)}>
              <h3>{String(row.display_name ?? row.title)}</h3>
              <ActionForm
                endpoint={
                  "admin/" +
                  (view === "sellers" ? "sellers" : "listings") +
                  "/" +
                  row.id +
                  "/approve"
                }
                fields={[
                  {
                    name: "decision",
                    label: "Decision",
                    options:
                      view === "sellers"
                        ? ["approved", "returned", "rejected", "suspended"]
                        : ["approved", "returned", "rejected"],
                  },
                  {
                    name: view === "sellers" ? "feedback" : "notes",
                    label: "Review feedback",
                    type: "textarea",
                    required: true,
                  },
                ]}
                label="Record decision"
              />
            </section>
          ))
        : null}
      {admin && view === "refunds"
        ? rows
            .filter((r) => r.status === "requested")
            .map((row) => (
              <section className="panel" key={String(row.id)}>
                <h3>
                  Refund {String(row.id)} · {String(row.currency)}{" "}
                  {String(row.amount)}
                </h3>
                <ActionForm
                  endpoint={"admin/refunds/" + row.id + "/approve"}
                  fields={[
                    {
                      name: "password",
                      label: "Confirm your password",
                      type: "password",
                      required: true,
                    },
                  ]}
                  label="Approve sandbox refund"
                />
              </section>
            ))
        : null}
      {admin && view === "seller-applications"
        ? rows.map((row) => (
            <section className="panel" key={String(row.id)}>
              <h2>{String(row.proposed_name)}</h2>
              <p>
                {String(row.status)} � {String(row.entity_type)} �{" "}
                {String(row.country)}
              </p>
              {row.status === "pending" ? (
                <>
                  <ActionButton
                    endpoint={
                      "admin/seller-applications/" + row.id + "/approve"
                    }
                    label="Approve identity access"
                  />
                  <ActionForm
                    endpoint={"admin/seller-applications/" + row.id + "/reject"}
                    fields={[
                      {
                        name: "rejection_reason",
                        label: "Rejection reason",
                        required: true,
                      },
                    ]}
                    label="Reject application"
                  />
                </>
              ) : null}
              {row.status === "approved" ? (
                <ActionForm
                  endpoint={"admin/sellers/" + row.seller_id + "/suspend"}
                  fields={[
                    {
                      name: "reason",
                      label: "Suspension reason (super admin only)",
                      required: true,
                    },
                  ]}
                  label="Suspend seller access"
                />
              ) : null}
            </section>
          ))
        : null}
      {admin && view === "cms" ? (
        <section className="panel">
          <h2>Publish a page</h2>
          <ActionForm
            endpoint="admin/cms"
            fields={[
              { name: "slug", label: "Page URL name", required: true },
              { name: "title", label: "Title", required: true },
              {
                name: "content",
                label: "Content",
                type: "textarea",
                required: true,
              },
              {
                name: "status",
                label: "Status",
                options: ["draft", "published"],
              },
            ]}
          />
        </section>
      ) : null}
      {admin && view === "promotions" ? (
        <section className="panel">
          <h2>Create a promotion</h2>
          <ActionForm
            endpoint="admin/promotions"
            fields={[
              { name: "code", label: "Code", required: true },
              { name: "currency", label: "Currency", options: ["USD", "CAD"] },
              { name: "amount", label: "Discount amount", required: true },
              {
                name: "max_redemptions",
                label: "Maximum redemptions",
                type: "number",
                required: true,
              },
              {
                name: "expires_at",
                label: "Expires at",
                type: "datetime-local",
                required: true,
              },
            ]}
          />
        </section>
      ) : null}
      {admin && view === "support"
        ? rows.map((row) => (
            <section className="panel" key={String(row.id)}>
              <h3>{String(row.subject)}</h3>
              <ActionForm
                endpoint={"admin/support/" + row.id + "/reply"}
                fields={[
                  {
                    name: "body",
                    label: "Reply",
                    type: "textarea",
                    required: true,
                  },
                  {
                    name: "status",
                    label: "Status",
                    options: ["waiting", "open", "closed"],
                  },
                ]}
              />
            </section>
          ))
        : null}
      {view === "files" ? <UploadForm /> : null}
      {view === "payouts" ? (
        <p className="notice">
          Payouts require approved processor onboarding, reserve policy and
          provider reconciliation. No automatic transfer is enabled.
        </p>
      ) : null}
      {view === "settings" ? (
        <p>
          <Link href="/security">Manage account security →</Link>
        </p>
      ) : null}
      {admin ? <PortalTools view={view} id={id} value={value} /> : null}
    </>
  );
}
