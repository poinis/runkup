import type { Metadata } from "next";
import { getMessages } from "@/i18n";
import { currentRunner } from "@/services/sessions";
import { RunnerSearch } from "./runner-search";

const m = getMessages();
export const metadata: Metadata = { title: m.social.searchRunners };
export const dynamic = "force-dynamic";

// ค้นหานักวิ่ง (ข้อ 4 ใน mockup): ช่องค้น + ผลลัพธ์พร้อมปุ่มติดตาม
export default async function RunnersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const [{ q }, viewer] = await Promise.all([searchParams, currentRunner()]);
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <h1 className="text-3xl font-bold leading-none">{m.social.searchRunners}</h1>
      <p className="mt-1 text-sm text-smoke">{m.social.searchHint}</p>
      <RunnerSearch initialQuery={q ?? ""} loggedIn={Boolean(viewer)} />
    </main>
  );
}
