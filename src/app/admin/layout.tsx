import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getMessages } from "@/i18n";
import { countPendingApprovals } from "@/services/admin";
import { countPendingSlips } from "@/services/registrations";
import { currentRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// เมนูแอดมิน (เฉพาะ RunKup Admin)
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const runner = await currentRunner();
  if (!runner) redirect("/login");
  if (!runner.isAdmin) notFound();
  const m = getMessages();
  const [approvals, slips] = await Promise.all([countPendingApprovals(), countPendingSlips()]);
  const tabs = [
    { href: "/admin/approvals", label: m.admin.approvals, n: approvals },
    { href: "/admin/slips", label: m.admin.slips, n: slips },
    { href: "/admin/events", label: m.admin.events },
    { href: "/admin/runners", label: m.admin.runners },
    { href: "/admin/audit", label: m.admin.audit },
  ];
  return (
    <div>
      <div className="mx-auto flex max-w-2xl gap-1 overflow-x-auto px-4 pt-4">
        {tabs.map((t) => (
          <Link key={t.href} href={t.href} className="whitespace-nowrap rounded-full border border-ink/20 px-3 py-1.5 text-sm font-medium hover:border-ink">
            {t.label}
            {"n" in t && t.n ? <span className="ml-1.5 rounded-full bg-bib px-1.5 text-xs font-bold text-navy">{t.n}</span> : null}
          </Link>
        ))}
      </div>
      {children}
    </div>
  );
}
