import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { teamDetail, teamRole } from "@/services/ops-teams";
import { currentRunner } from "@/services/sessions";
import { TeamAdmin } from "./team-admin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "ทีมอาสา" };

export default async function TeamPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const runner = await currentRunner();
  if (!runner) redirect(`/login?next=/ops/teams/${teamId}`);
  const role = await teamRole(Number(teamId), runner.id);
  if (!role) notFound();
  const d = await teamDetail(Number(teamId));
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <p className="text-sm text-smoke">
        <Link href="/ops/teams" className="underline">
          ทีมอาสา
        </Link>
      </p>
      <h1 className="text-3xl font-bold leading-none">{d.team.name}</h1>
      {d.team.about ? <p className="mt-1 text-ink-2">{d.team.about}</p> : null}
      <TeamAdmin teamId={d.team.id} role={role} meId={runner.id} initial={JSON.parse(JSON.stringify(d))} />
    </main>
  );
}
