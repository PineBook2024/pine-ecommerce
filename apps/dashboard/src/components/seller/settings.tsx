import Link from "next/link";
import { AdminIcon } from "@/components/admin/icon";
export function SellerSettings() {
  const links = [
    [
      "shield",
      "Account & Security",
      "Manage your password and two-factor authentication.",
      "/security",
    ],
    [
      "book",
      "Publishing Library",
      "Manage book details, editions and secure files.",
      "/seller/books",
    ],
    [
      "tag",
      "Pricing & Promotions",
      "Maintain USD and CAD prices and promotional offers.",
      "/seller/pricing",
    ],
    [
      "wallet",
      "Earnings & Payouts",
      "Review earnings, eligibility and payout history.",
      "/seller/earnings",
    ],
    [
      "chart",
      "Sales Reports",
      "Explore verified sales and export your reports.",
      "/seller/analytics",
    ],
    [
      "truck",
      "Print on Demand",
      "Review print product readiness and specifications.",
      "/seller/pod-products",
    ],
  ];
  return (
    <section className="stack">
      <h1>Author Settings</h1>
      <p>
        Manage your publishing workspace and account. Use the seller
        organization selector above to switch organizations.
      </p>
      <div className="bh-settings-grid">
        {links.map(([icon, title, description, href]) => (
          <Link
            prefetch={false}
            key={href}
            href={href}
            className="bh-setting-card"
          >
            <span className="sales-icon">
              <AdminIcon name={icon} />
            </span>
            <h2>{title}</h2>
            <p>{description}</p>
            <span>
              Manage <AdminIcon name="arrow" size={16} />
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
