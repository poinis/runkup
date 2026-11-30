import { notFound, redirect } from "next/navigation";
import { getMessages } from "@/i18n";
import { fmtDateTime } from "@/lib/format";
import { listApprovals } from "@/services/admin";
import { currentRunner } from "@/services/sessions";
import { ApprovalActions } from "./approval-actions";

export const dynamic = "force-dynamic";

// คิวอนุมัติ Race เก็บเงิน (RunKup Admin)
export default async function ApprovalsPage() {
  const runner = await currentRunner();
  if (!runner) redirect("/login");
  if (!runner.isAdmin) notFound();
  const m = getMessages();
  const events = await listApprovals();
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <h1 className="mb-5 text-4xl font-bold leading-none">{m.admin.approvals}</h1>
      {events.length === 0 ? (
        <p className="rounded-[var(--radius-card)] border border-dashed border-ink/30 p-8 text-center text-smoke">{m.admin.empty}</p>
      ) : (
        <div className="space-y-4">
          {events.map((e) => (
            <div key={e.id} className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
              <a href={`/e/${e.slug}`} target="_blank" rel="noreferrer" className="text-xl font-bold underline">
                {e.title}
              </a>
              <p className="text-sm text-smoke">
                {fmtDateTime(e.startsAt)} · {e.locationName}, {e.province}
              </p>
              <dl className="mt-3 grid grid-cols-[6rem_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-smoke">{m.admin.organizer}</dt>
                <dd>
                  {e.organizerDetails.orgName} · @{e.organizer?.handle} · {e.organizerDetails.contactPhone}
                </dd>
                <dt className="text-smoke">{m.admin.bank}</dt>
                <dd>
                  {e.organizerDetails.bankName} {e.organizerDetails.bankAccount} ({e.organizerDetails.bankAccountName})
                </dd>
              </dl>
              <ApprovalActions eventId={e.id} />
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
