import { getMessages } from "@/i18n";
import { fmtDateTime } from "@/lib/format";
import { listAudit } from "@/services/admin";

export const dynamic = "force-dynamic";

export default async function AdminAuditPage() {
  const m = getMessages();
  const actions = await listAudit();
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <h1 className="mb-4 text-4xl font-bold leading-none">{m.admin.audit}</h1>
      <ul className="divide-y divide-bone-2 border-y border-bone-2 text-sm">
        {actions.map((a) => (
          <li key={a.id} className="py-2">
            <span className="font-mono text-xs text-smoke">{fmtDateTime(a.createdAt)}</span> · <span className="font-semibold">{a.action}</span> {a.targetType}#{a.targetId} · @{a.admin}
            {a.note ? <div className="text-xs text-smoke">{a.note}</div> : null}
          </li>
        ))}
      </ul>
    </main>
  );
}
