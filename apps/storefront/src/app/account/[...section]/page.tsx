import { MarketingPreferences } from "@/components/marketing-preferences";
import { OrdersScreen } from "@/components/store-pages/orders";
import {
  AccountExtras,
  isExtraSection,
} from "@/components/store-pages/account-extras";
import {
  LibraryScreen,
  ProfileScreen,
} from "@/components/store-pages/account-screens";
import { Notifications } from "@/components/notifications";
import { TwoFactor } from "@/components/two-factor";
import { api, identity } from "@/lib/session";
import { redirect, notFound } from "next/navigation";
import { Records } from "@/components/records";
import { ActionForm, ActionButton } from "@/components/forms";
import { Download } from "@/components/purchase";
import Link from "next/link";
import { records } from "@books/api-client";
export default async function Account({
  params,
}: {
  params: Promise<{ section: string[] }>;
}) {
  const me = await identity();
  if (!me) redirect("/login");
  const [section, id] = (await params).section;
  if (isExtraSection(section)) {
    const endpoints = {
      wishlist: "wishlist",
      addresses: "account/addresses",
      notifications: "notifications",
    };
    let value: unknown;
    let error: string | undefined;
    if (section in endpoints) {
      try {
        value = (
          await api<{ data: unknown }>(
            endpoints[section as keyof typeof endpoints],
          )
        ).data;
      } catch {
        error = "We couldn’t load your account information. Please try again.";
      }
    }
    return (
      <AccountExtras
        section={section}
        value={value}
        error={error}
        user={me.user}
        mfa={me.mfa_confirmed}
      />
    );
  }
  if (section === "profile") return <ProfileScreen user={me.user} />;
  if (section === "marketing-preferences")
    return (
      <main className="container">
        <MarketingPreferences />
      </main>
    );
  if (section === "library")
    return <LibraryScreen id={id ? Number(id) : undefined} />;
  if (section === "orders")
    return <OrdersScreen id={id ? Number(id) : undefined} />;
  const map: Record<string, string> = {
    orders: "orders",
    library: "library",
    wishlist: "wishlist",
    profile: "account/profile",
    addresses: "account/addresses",
    notifications: "notifications",
    support: "support",
    settings: "auth/me",
  };
  if (!map[section]) notFound();
  const result = await api<{ data: unknown }>(
    map[section] +
      ((section === "orders" || section === "support") && id ? "/" + id : ""),
  );
  return (
    <main className="container">
      <span className="eyebrow">Your corner of the bookstore</span>
      <h1>{section.charAt(0).toUpperCase() + section.slice(1)}</h1>
      <nav className="tabs">
        {Object.keys(map).map((s) => (
          <Link key={s} href={"/account/" + s}>
            {s}
          </Link>
        ))}
      </nav>
      {section === "notifications" ? (
        <Notifications value={result.data} />
      ) : section === "library" ? (
        records(result.data).map((item) => (
          <div className="panel bar" key={String(item.id)}>
            <div>
              <h3>{String(item.title)}</h3>
              <span className="badge">
                {String(item.edition_format)} · {String(item.status)}
              </span>
            </div>
            {item.status === "active" ? (
              <Download id={Number(item.id)} />
            ) : null}
          </div>
        ))
      ) : (
        <Records
          value={result.data}
          linkPrefix={
            section === "orders" && !id
              ? "/account/orders/"
              : section === "support" && !id
                ? "/account/support/"
                : undefined
          }
        />
      )}{" "}
      {section === "orders" && id ? (
        <div className="panel">
          <h3>Order items</h3>
          <Records value={(result.data as { items?: unknown }).items} />
          <h3>Request a refund</h3>
          <ActionForm
            endpoint={"orders/" + id + "/refund-requests"}
            fields={[
              {
                name: "reason",
                label: "Reason",
                type: "textarea",
                required: true,
              },
            ]}
            label="Submit request"
          />
        </div>
      ) : null}
      {section === "profile" ? (
        <ActionForm
          endpoint="account/profile"
          method="PATCH"
          fields={[{ name: "name", label: "Full name", required: true }]}
        />
      ) : null}
      {section === "addresses" ? (
        <ActionForm
          endpoint="account/addresses"
          fields={["recipient", "line1", "city", "region", "postal_code"]
            .map((name) => ({
              name,
              label: name.replaceAll("_", " "),
              required: true,
            }))
            .concat([
              { name: "country", label: "Country (US or CA)", required: true },
            ])}
        />
      ) : null}
      {section === "support" && id ? (
        <>
          <Records value={(result.data as { messages?: unknown }).messages} />
          <ActionForm
            endpoint={"support/" + id}
            fields={[
              {
                name: "body",
                label: "Your message",
                type: "textarea",
                required: true,
              },
            ]}
            label="Send reply"
          />
        </>
      ) : null}
      {section === "support" && !id ? (
        <ActionForm
          endpoint="support"
          fields={[
            { name: "subject", label: "Subject", required: true },
            {
              name: "body",
              label: "How can we help?",
              type: "textarea",
              required: true,
            },
          ]}
          label="Send request"
        />
      ) : null}
      {section === "settings" ? (
        <>
          <TwoFactor />
          <ActionButton
            endpoint="auth/resend-verification"
            label="Resend verification email"
          />
          <ActionForm
            endpoint="auth/logout"
            fields={[]}
            label="Sign out"
            redirectTo="/login"
          />
        </>
      ) : null}
    </main>
  );
}
