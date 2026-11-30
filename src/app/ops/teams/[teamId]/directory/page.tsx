import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { listDirectory } from "@/services/ops-directory";
import { teamDetail, teamRole } from "@/services/ops-teams";
import { currentRunner } from "@/services/sessions";
import { DirectoryBoard } from "./directory-board";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "อาสาทั้งระบบ" };

export default async function DirectoryPage({ params }: { params: Promise<{ teamId: string }> }) {
  const teamId = Number((await params).teamId);
  const runner = await currentRunner();
  if (!runner) redirect(`/login?next=/ops/teams/${teamId}/directory`);
  if (!(await teamRole(teamId, runner.id))) notFound();
  const [{ team }, first] = await Promise.all([teamDetail(teamId), listDirectory(teamId, {})]);
  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <p className="text-sm text-smoke">
        <Link href={`/ops/teams/${teamId}`} className="underline">
          {team.name}
        </Link>
      </p>
      <h1 className="text-3xl font-bold leading-none">อาสาทั้งระบบ</h1>
      <p className="mt-2 text-sm text-ink-2">
        นักวิ่งที่ยินยอมให้ทีมอาสาเห็นโปรไฟล์เพื่อชวนไปช่วยงาน ใช้ติดต่อเรื่องงานอาสาเท่านั้น ห้ามนำเบอร์ไปใช้เรื่องอื่น เพิ่มเข้าคลังทีมแล้วจะชวนลงจุดในงานที่ทีมดูแลได้
      </p>
      <DirectoryBoard teamId={teamId} initial={JSON.parse(JSON.stringify(first))} />
    </main>
  );
}
