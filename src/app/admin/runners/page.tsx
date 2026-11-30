import { getMessages } from "@/i18n";
import Link from "next/link";
import { listRunnersForAdmin } from "@/services/admin";
import { lineSummaries } from "@/services/admin-runner";
import { AdminAction } from "../admin-action";

export const dynamic = "force-dynamic";

export default async function AdminRunnersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const m = getMessages();
  const runners = await listRunnersForAdmin(q);
  const line = await lineSummaries(runners.map((r) => r.runnerId));
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <h1 className="text-4xl font-bold leading-none">{m.admin.runners}</h1>
        <AdminAction url="/api/v1/admin/line-sync" label="ดึงข้อมูล LINE ทุกคน" />
      </div>
      <form method="get" className="mb-4">
        <input name="q" defaultValue={q ?? ""} placeholder={m.admin.search} className="w-full rounded-lg border border-ink/25 bg-surface px-3 py-2 text-sm outline-none focus:border-track" />
      </form>
      <ul className="divide-y divide-bone-2 border-y border-bone-2 text-sm">
        {runners.map((r) => (
          <li key={r.runnerId} className="flex items-center justify-between gap-3 py-3">
            {line.get(r.runnerId)?.pictureUrl || r.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={r.avatarUrl ?? line.get(r.runnerId)!.pictureUrl!} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
            ) : (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-2 font-bold" aria-hidden="true">
                {r.nickname.slice(0, 1)}
              </span>
            )}
            <Link href={`/admin/runners/${r.runnerId}`} className="min-w-0 flex-1">
              <div className="font-semibold">
                {r.nickname} <span className="font-normal text-smoke">@{r.handle}</span>
                {r.isAdmin ? <span className="ml-2 rounded bg-track px-1.5 py-0.5 text-[10px] text-primary-fg">ADMIN</span> : null}
                {r.suspendedAt ? <span className="ml-2 rounded bg-danger-strong px-1.5 py-0.5 text-[10px] text-white">{m.admin.suspended}</span> : null}
              </div>
              <div className="text-xs text-smoke">
                {r.fullName} · {r.runnerId} · {r.phone}
                {line.has(r.runnerId) ? <span className="ml-1 text-[#06c755]">· LINE {line.get(r.runnerId)?.displayName ?? ""}{line.get(r.runnerId)?.friend === false ? " (ไม่ได้เป็นเพื่อน)" : ""}</span> : null}
              </div>
            </Link>
            {r.suspendedAt ? (
              <AdminAction url={`/api/v1/admin/runners/${r.runnerId}/unsuspend`} label={m.admin.unsuspend} />
            ) : (
              <AdminAction url={`/api/v1/admin/runners/${r.runnerId}/suspend`} label={m.admin.suspend} danger askNote />
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
