import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PoolBoard } from "@/app/ops/pool/pool-board";
import { listPool } from "@/services/ops-pool";
import { teamDetail, teamRole } from "@/services/ops-teams";
import { currentRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "คลังอาสาของทีม" };

export default async function TeamPoolPage({ params }: { params: Promise<{ teamId: string }> }) {
  const teamId = Number((await params).teamId);
  const runner = await currentRunner();
  if (!runner) redirect(`/login?next=/ops/teams/${teamId}/pool`);
  if (!(await teamRole(teamId, runner.id))) notFound();
  const [{ team }, pool] = await Promise.all([teamDetail(teamId), listPool({ teamId })]);
  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <p className="text-sm text-smoke">
        <Link href={`/ops/teams/${teamId}`} className="underline">
          {team.name}
        </Link>
      </p>
      <h1 className="text-3xl font-bold leading-none">คลังอาสาของทีม</h1>
      <p className="mt-2 text-sm text-ink-2">อาสาที่เคยสมัครผ่านทีมนี้ ใช้ได้ทุกงานที่ทีมดูแล ผู้จัดงานไม่เห็นคลังนี้</p>
      <PoolBoard initial={JSON.parse(JSON.stringify(pool))} apiBase={`/api/v1/ops/teams/${teamId}/pool`} eventLink={`/ops/teams/${teamId}/events/{id}`} />
    </main>
  );
}
