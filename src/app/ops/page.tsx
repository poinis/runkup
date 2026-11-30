import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, eq, notInArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { fmtDate } from "@/lib/format";
import { currentRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "ห้องควบคุมวันงาน" };

// รวมงานที่ฉันเข้าห้องควบคุมได้: ผู้จัด (ทุกงานที่ยังไม่ยกเลิก) + ผู้ควบคุมวันงาน
export default async function OpsIndex() {
  const runner = await currentRunner();
  if (!runner) redirect("/login?next=/ops");
  const { events, eventRoles } = schema;
  const rows = await db
    .select({ id: events.id, title: events.title, startsAt: events.startsAt, role: eventRoles.role, enabled: events.opsEnabledAt })
    .from(eventRoles)
    .innerJoin(events, eq(events.id, eventRoles.eventId))
    .where(and(eq(eventRoles.runnerId, runner.id), notInArray(events.status, ["cancelled", "suspended"])))
    .orderBy(asc(events.startsAt));
  const list = rows.filter((r) => r.role === "organizer" || (r.role === "controller" && r.enabled));
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <h1 className="text-3xl font-bold leading-none">ห้องควบคุมวันงาน</h1>
      <p className="mt-1 text-sm text-smoke">งานที่คุณเป็นผู้จัดหรือผู้ควบคุมวันงาน</p>
      <Link href="/ops/teams" className="mt-4 flex items-center gap-3 rounded-[var(--radius-card)] border border-bone-2 bg-surface px-4 py-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lime text-navy" aria-hidden="true">
          👥
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">ทีมอาสา</span>
          <span className="block text-xs text-smoke">ทีมอาสาแยกหน่วย ผูกเข้างานด้วยรหัสเชิญจากผู้จัด</span>
        </span>
        <span aria-hidden="true" className="text-smoke">›</span>
      </Link>
      {list.some((r) => r.role === "organizer") ? (
        <Link href="/ops/pool" className="mt-4 flex items-center gap-3 rounded-[var(--radius-card)] border border-bone-2 bg-surface px-4 py-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky text-white" aria-hidden="true">
            🙌
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">คลังอาสาของฉัน</span>
            <span className="block text-xs text-smoke">อาสาที่เคยช่วยงานของคุณ ใช้ซ้ำได้ทุกงาน</span>
          </span>
          <span aria-hidden="true" className="text-smoke">›</span>
        </Link>
      ) : null}
      {list.length === 0 ? (
        <p className="mt-6 rounded-[var(--radius-card)] border border-dashed border-ink/30 p-6 text-center text-sm text-smoke">ยังไม่มีงานที่คุณดูแล</p>
      ) : (
        <ul className="mt-4 divide-y divide-bone-2 rounded-[var(--radius-card)] border border-bone-2 bg-surface">
          {list.map((r) => (
            <li key={r.id}>
              <Link href={`/ops/${r.id}`} className="flex items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{r.title}</span>
                  <span className="block text-xs text-smoke">
                    {fmtDate(r.startsAt)} · {r.role === "organizer" ? "ผู้จัด" : "ผู้ควบคุมวันงาน"}
                    {r.enabled ? "" : " · ยังไม่เปิดห้องควบคุม"}
                  </span>
                </span>
                <span aria-hidden="true" className="text-smoke">
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
