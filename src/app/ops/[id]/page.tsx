import { redirect } from "next/navigation";
import Link from "next/link";
import QRCode from "qrcode";
import { CopyLink } from "./copy-link";
import { opsOverview } from "@/services/ops";
import { EnableOpsButton } from "./enable-button";
import { loadOpsPage, loadOpsPageView } from "./load";
import { PublicLink } from "./public-link";
import { ShareLinks } from "./share-links";
import { listShareLinks } from "@/services/ops-share";
import { listTeams } from "@/services/ops-crew";

export const dynamic = "force-dynamic";

// ภาพรวม Ops Room: ยังไม่เปิด → อธิบาย + ปุ่มเปิด (ผู้จัด) · เปิดแล้ว → ลำดับงานเตรียมวันงาน
export default async function OpsHome({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await loadOpsPageView(id, null);
  if (v.link) redirect(`/ops/${v.event.id}/${v.link.pages[0]}`);
  const { event, access } = await loadOpsPage(id);

  if (!event.opsEnabledAt) {
    return (
      <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface px-5 py-5">
        <h2 className="text-xl font-bold">วางแผนและคุมวันงานในที่เดียว</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px] text-ink-2">
          <li>วาดเส้นทางแยกแต่ละระยะ พร้อมป้ายกิโลและทิศทาง</li>
          <li>ปักจุดน้ำ จุดแพทย์ จุดจราจร และจุดประจำการอื่นๆ</li>
          <li>จัดทีมงานภาคสนามลงจุด เช็กอินด้วย GPS และรูปถ่ายในวันงาน</li>
          <li>ห้องควบคุมสด เห็นทุกจุดว่าใครมาแล้ว และรับแจ้งเหตุ</li>
        </ul>
        {access === "organizer" ? <EnableOpsButton eventId={event.id} /> : <p className="mt-3 text-sm text-smoke">รอผู้จัดเปิดห้องควบคุมวันงานก่อน</p>}
      </section>
    );
  }

  const o = await opsOverview(event, access);
  const steps = [
    { href: `/ops/${event.id}/route`, title: "เส้นทางแต่ละระยะ", detail: o.progress.distances ? `วาดแล้ว ${o.progress.routes} จาก ${o.progress.distances} ระยะ` : "งานนี้ยังไม่มีระยะ", done: o.progress.distances > 0 && o.progress.routes === o.progress.distances, ready: true },
    { href: `/ops/${event.id}/stations`, title: "จุดประจำการ", detail: o.progress.stations ? `${o.progress.stations} จุด · ต้องการ ${o.progress.need} คน` : "จุดน้ำ แพทย์ จราจร และอื่นๆ", done: o.progress.stations > 0, ready: true },
    { href: `/ops/${event.id}/crew`, title: "ทีมงานภาคสนาม", detail: o.progress.crew ? `${o.progress.crew} คน · ลงจุดแล้ว ${o.progress.assigned} จากที่ต้องการ ${o.progress.need}` : "นำเข้ารายชื่อและจัดลงจุด", done: o.progress.need > 0 && o.progress.assigned >= o.progress.need, ready: true },
    { href: `/ops/${event.id}/control`, title: "ห้องควบคุมวันงาน", detail: "ดูสถานะทุกจุด ยืนยันเช็กอิน และรับแจ้งเหตุสด", done: false, ready: true },
  ];
  const checkinUrl = `${process.env.APP_URL ?? "https://runkup.com"}/ops/c/${event.id}`;
  const qr = await QRCode.toString(checkinUrl, { type: "svg", margin: 1, width: 160, color: { dark: "#0a1130", light: "#ffffff" } });
  return (
    <div className="space-y-4">
    <ol className="space-y-2">
      {steps.map((s, i) => {
        const body = (
          <div className="flex items-center gap-3 rounded-[var(--radius-card)] border border-bone-2 bg-surface px-4 py-3">
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-display font-bold ${s.done ? "bg-lime text-navy" : s.ready ? "bg-navy text-[#f3f2ec]" : "bg-surface-2 text-smoke"}`}
              aria-hidden="true"
            >
              {s.done ? "✓" : i + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{s.title}</span>
              <span className="block text-sm text-smoke">{s.ready ? s.detail : `${s.detail} · เร็วๆ นี้`}</span>
            </span>
            {s.href ? <span aria-hidden="true" className="text-smoke">›</span> : null}
          </div>
        );
        return <li key={s.title}>{s.href ? <Link href={s.href}>{body}</Link> : <div className="opacity-60">{body}</div>}</li>;
      })}
    </ol>
    <section className="flex flex-col gap-4 rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4 sm:flex-row sm:items-center">
      <div className="h-40 w-40 shrink-0 self-center overflow-hidden rounded-xl bg-white p-1" role="img" aria-label="QR เปิดหน้าเช็กอินทีมงาน" dangerouslySetInnerHTML={{ __html: qr }} />
      <div className="min-w-0">
        <h2 className="text-lg font-bold">ลิงก์เช็กอินทีมงาน</h2>
        <p className="mt-1 text-sm text-ink-2">ส่งให้ทีมงานภาคสนามทาง LINE หรือพิมพ์ QR ติดจุด ทีมงานใส่รหัสจุด แตะชื่อตัวเอง แล้วถ่ายรูปเช็กอิน ไม่ต้องมีบัญชี RunKup</p>
        <p className="mt-2 break-all font-mono text-sm">{checkinUrl}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <CopyLink url={checkinUrl} />
          <a href={`/ops/c/${event.id}`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center rounded-full border border-bone-2 bg-surface px-3 text-sm font-semibold">
            เปิดหน้าเช็กอิน
          </a>
        </div>
        {event.status === "draft" ? <p className="mt-2 text-xs text-smoke">งานยังเป็นร่าง: เช็กอินได้ทุกเวลา ใช้ซ้อมระบบได้ เผยแพร่แล้วจะเปิดเฉพาะวันงาน 3 ชม. ก่อนปล่อยตัวถึง 6 ชม. หลังปล่อยตัว</p> : null}
      </div>
    </section>
    <PublicLink eventId={event.id} initialUrl={event.opsPublicToken ? `${process.env.APP_URL ?? "https://runkup.com"}/ops/p/${event.opsPublicToken}` : null} canEdit={access === "organizer"} />
    {access === "organizer" ? <ShareLinks eventId={event.id} initial={JSON.parse(JSON.stringify(await listShareLinks(event.id)))} teams={await listTeams(event.id)} /> : null}
    </div>
  );
}
