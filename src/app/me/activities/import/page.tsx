import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentRunner } from "@/services/sessions";
import { StravaImport } from "./strava-import";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "นำเข้าจาก Strava" };

// นำเข้าประวัติจากไฟล์ส่งออกบัญชี Strava (ฟรี ไม่ต้องใช้ Strava API) — แตก zip ในเบราว์เซอร์ ส่งขึ้นทีละกิจกรรม
export default async function StravaImportPage() {
  const runner = await currentRunner();
  if (!runner) redirect("/login?next=/me/activities/import");
  return (
    <main className="mx-auto max-w-md px-4 py-6">
      <h1 className="text-4xl font-bold leading-none">นำเข้าจาก Strava</h1>
      <p className="mt-2 mb-5 text-sm text-smoke">ย้ายประวัติการวิ่งทั้งหมดจาก Strava มาไว้ใน RunKup ครั้งเดียว ไม่นับเป็นสถิติดีสุด (PB) เหมือนการซ้อมอื่นๆ</p>
      <StravaImport />
    </main>
  );
}
