import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { listPool } from "@/services/ops-pool";
import { currentRunner } from "@/services/sessions";
import { PoolBoard } from "./pool-board";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "คลังอาสาของฉัน" };

export default async function PoolPage() {
  const runner = await currentRunner();
  if (!runner) redirect("/login?next=/ops/pool");
  const pool = await listPool({ ownerId: runner.id });
  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <p className="text-sm text-smoke">
        <Link href="/ops" className="underline">
          ห้องควบคุมวันงาน
        </Link>
      </p>
      <h1 className="text-3xl font-bold leading-none">คลังอาสาของฉัน</h1>
      <p className="mt-2 text-sm text-ink-2">
        อาสาที่เคยสมัครงานของคุณ รับเข้าคลังครั้งเดียวแล้วใช้ได้ทุกงาน งานที่เปิดอนุมัติอัตโนมัติจะลงตำแหน่งให้อาสาในคลังทันที คนที่ไม่รับจะสมัครงานของคุณไม่ได้ แท็กและหมายเหตุอาสาไม่เห็น
      </p>
      <PoolBoard initial={JSON.parse(JSON.stringify(pool))} />
    </main>
  );
}
