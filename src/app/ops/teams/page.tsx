import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { myTeams } from "@/services/ops-teams";
import { currentRunner } from "@/services/sessions";
import { CreateTeam } from "./create-team";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "ทีมอาสา" };

export default async function TeamsPage() {
  const runner = await currentRunner();
  if (!runner) redirect("/login?next=/ops/teams");
  const teams = await myTeams(runner.id);
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <p className="text-sm text-smoke">
        <Link href="/ops" className="underline">
          ห้องควบคุมวันงาน
        </Link>
      </p>
      <h1 className="text-3xl font-bold leading-none">ทีมอาสา</h1>
      <p className="mt-2 text-sm text-ink-2">ทีมอาสาแยกหน่วยจากผู้จัด มีคลังอาสาและจ่ายค่าตอบแทนเอง ผูกเข้างานด้วยรหัสเชิญจากผู้จัด แล้วรับสมัครและจัดคนลงจุดของงานนั้น</p>
      {teams.length ? (
        <ul className="mt-4 divide-y divide-bone-2 rounded-[var(--radius-card)] border border-bone-2 bg-surface">
          {teams.map((t) => (
            <li key={t.id}>
              <Link href={`/ops/teams/${t.id}`} className="flex items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{t.name}</span>
                  <span className="block text-xs text-smoke">{t.role === "leader" ? "หัวหน้าทีม" : "ทีมงาน"}</span>
                </span>
                <span aria-hidden="true" className="text-smoke">
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <CreateTeam />
    </main>
  );
}
