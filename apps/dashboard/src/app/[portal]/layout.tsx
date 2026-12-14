import { SellerContexts } from "@/components/seller-contexts";
import { identity, api } from "@/lib/session";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ApiError } from "@books/api-client";
import { AdminShell } from "@/components/admin/shell";
export default async function Layout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ portal: string }>;
}) {
  const { portal } = await params;
  if (!["seller", "admin"].includes(portal)) notFound();
  const me = await identity();
  if (!me) redirect("/login");
  if (portal === "admin" && !me.permissions.includes("operations.read"))
    return (
      <main className="container">
        <h1>Access restricted</h1>
        <p>Your account does not have administrative access.</p>
      </main>
    );
  if (!me.user.email_verified_at) redirect("/email-unverified");
  if (portal === "admin" && !me.mfa_confirmed) redirect("/security");
  if (
    portal === "seller" &&
    !me.sellers.some(
      (s) => s.status === "approved" && s.membership_status === "active",
    )
  )
    return (
      <main className="container">
        <h1>Your seller application</h1>
        <p>An approved seller organization and verified email are required.</p>
        <Link href="/apply">Apply or view your status →</Link>
      </main>
    );
  let adminCounts: { pending_sellers?: number; orders?: number } = {};
  try {
    const response = await api<{
      data: { pending_sellers?: number; orders?: number };
    }>(portal + "/dashboard");
    if (portal === "admin") adminCounts = response.data;
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) redirect("/login");
    if (e instanceof ApiError && [403, 404].includes(e.status))
      return (
        <main className="container">
          <h1>Additional verification required</h1>
          <p>Verify your email and sign in with your authenticator code.</p>
          <Link href="/security">Account security</Link>
          {portal === "seller" ? (
            <SellerContexts
              sellers={me.sellers.filter(
                (s) =>
                  s.status === "approved" && s.membership_status === "active",
              )}
            />
          ) : null}
        </main>
      );
    throw e;
  }
  if (portal === "admin")
    return (
      <AdminShell
        name={me.user.name}
        pendingSellers={adminCounts.pending_sellers ?? 0}
        orderCount={adminCounts.orders ?? 0}
      >
        {children}
      </AdminShell>
    );
  return (
    <AdminShell
      portal="seller"
      name={me.user.name}
      pendingSellers={0}
      orderCount={0}
      sellerSelector={
        <details className="seller-context-picker">
          <summary>Seller organization</summary>
          <SellerContexts
            sellers={me.sellers.filter(
              (s) =>
                s.status === "approved" && s.membership_status === "active",
            )}
          />
        </details>
      }
    >
      {children}
    </AdminShell>
  );
}
