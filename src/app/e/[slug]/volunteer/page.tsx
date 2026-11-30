import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fmtDateTime } from "@/lib/format";
import { getEventByIdOrSlug } from "@/services/events";
import { acceptingVolunteers, myApplication, openPositions } from "@/services/ops-volunteer";
import { currentRunner } from "@/services/sessions";
import { eventTeams } from "@/services/ops-teams";
import { VolunteerApply } from "./volunteer-apply";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const e = await getEventByIdOrSlug((await params).slug);
  return { title: e ? `อาสาสมัคร · ${e.title}` : "อาสาสมัคร" };
}

// หน้าสมัครอาสาสมัครของงาน: เลือก 1–3 ตำแหน่งที่ผู้จัดเปิดรับ
export default async function VolunteerPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const e = await getEventByIdOrSlug(slug);
  if (!e || !e.opsEnabledAt || !e.opsVolunteerOpen || e.status !== "published") notFound();
  const viewer = await currentRunner();
  const [positions, mine, teams] = await Promise.all([openPositions(e.id), viewer ? myApplication(e.id, viewer.id) : null, eventTeams(e.id)]);
  return (
    <main className="mx-auto max-w-2xl px-4 py-5">
      <p className="text-sm text-smoke">
        <Link href={`/e/${e.slug}`} className="underline">
          {e.title}
        </Link>{" "}
        · {fmtDateTime(e.startsAt)}
      </p>
      <h1 className="mt-1 text-2xl font-bold">สมัครอาสาสมัคร</h1>
      {teams.length === 1 ? <p className="mt-1 text-sm font-semibold text-sky-ink">อาสางานนี้ดูแลโดย {teams[0].name}</p> : null}
      {e.opsVolunteerInfo ? <p className="mt-2 whitespace-pre-wrap text-ink-2">{e.opsVolunteerInfo}</p> : null}
      <ul className="mt-3 space-y-1 text-sm text-ink-2">
        {e.opsVolunteerPay ? <li>ค่าตอบแทน {e.opsVolunteerPay.toLocaleString("th-TH")} บาท โอนเข้าบัญชีที่คุณตั้งไว้ในหน้างานอาสาของฉัน</li> : null}
        <li>{e.opsVolunteerAuto ? "อาสาที่ผู้จัดรับเข้าคลังแล้วได้ตำแหน่งแรกที่ยังว่างทันที ครั้งแรกรอผู้จัดยืนยัน" : "ผู้จัดเป็นคนยืนยันตำแหน่ง แจ้งผลทาง LINE หรืออีเมล"}</li>
        <li>ยกเลิกได้ถึง {e.opsVolunteerCancelHours} ชั่วโมงก่อนเวลารายงานตัว หลังจากนั้นจะนับเป็นยกเลิกกระชั้น</li>
      </ul>
      <VolunteerApply
        eventId={e.id}
        slug={e.slug}
        accepting={acceptingVolunteers(e)}
        loggedIn={Boolean(viewer)}
        mine={mine}
        teams={teams.map((t) => ({ id: t.id, name: t.name, about: t.about }))}
        positions={positions.map((p) => ({ id: p.id, code: p.code, name: p.name, kind: p.kind, kmMark: p.kmMark, shiftStart: p.shiftStart, shiftEnd: p.shiftEnd, left: Math.max(0, p.needCount - p.taken) }))}
      />
    </main>
  );
}
