import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getEventByIdOrSlug } from "@/services/events";
import { CrewCheckin } from "./crew-checkin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "เช็กอินทีมงาน", robots: { index: false } };

// หน้าเช็กอินภาคสนาม (สาธารณะ ไม่ต้องล็อกอิน) — Crew ใส่รหัสจุด → แตะชื่อ → ถ่ายรูป + GPS
export default async function CrewCheckinPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const event = await getEventByIdOrSlug(eventId);
  if (!event || !event.opsEnabledAt) notFound();
  return (
    <main className="mx-auto max-w-md px-4 py-5">
      <CrewCheckin eventId={event.id} title={event.title} />
    </main>
  );
}
