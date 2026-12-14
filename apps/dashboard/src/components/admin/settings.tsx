import Link from "next/link";
import { AdminIcon } from "./icon";
export function AdminSettings() {
  const sections = [
    {
      title: "Commerce configuration",
      description:
        "Manage sandbox checkout controls, supported markets and operational policies.",
      icon: "cart",
      href: "commerce-settings",
    },
    {
      title: "Account & access",
      description:
        "Review customer accounts and staff roles through the existing access workflow.",
      icon: "users",
      href: "customers",
    },
    {
      title: "Pricing & currencies",
      description:
        "Manage independent USD/CAD pricing, approval policies and promotional rules.",
      icon: "tag",
      href: "pricing",
    },
    {
      title: "Finance policies",
      description:
        "Review commission rules, balance holds and the financial approval workflow.",
      icon: "wallet",
      href: "finance",
    },
    {
      title: "Website & marketing",
      description:
        "Manage content pages, homepage banners, collections and campaigns.",
      icon: "megaphone",
      href: "cms",
    },
    {
      title: "Monitoring & readiness",
      description:
        "Inspect service health, audit trails and deployment readiness checks.",
      icon: "shield",
      href: "monitoring",
    },
  ];
  return (
    <section className="stack">
      <h1>Platform settings</h1>
      <p>
        Manage marketplace controls from their dedicated workspaces. Changes
        retain the existing review and permission requirements.
      </p>
      <div className="bh-settings-grid">
        {sections.map((section) => (
          <Link
            prefetch={false}
            className="bh-setting-card"
            href={"/admin/" + section.href}
            key={section.href}
          >
            <span>
              <AdminIcon name={section.icon} size={25} />
            </span>
            <h2>{section.title}</h2>
            <p>{section.description}</p>
            <small>
              Open settings <AdminIcon name="arrow" size={15} />
            </small>
          </Link>
        ))}
      </div>
      <div className="panel">
        <h2>Personal account security</h2>
        <p>Manage your authenticator, password and session security.</p>
        <Link prefetch={false} className="button" href="/security">
          Manage account security ↗
        </Link>
      </div>
    </section>
  );
}
