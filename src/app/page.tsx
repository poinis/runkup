import Link from "next/link";
import { BibCard } from "@/components/bib-card";
import { LogoMark } from "@/components/logo";
import { EventCard } from "@/components/event-card";
import { getMessages } from "@/i18n";
import { listPublicEvents } from "@/services/events";
import { currentRunner } from "@/services/sessions";
import { Feed } from "./feed";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const m = getMessages();
  const runner = await currentRunner();
  // ล็อกอินแล้ว → หน้าแรกเป็นฟีด (ตาม mockup); ยังไม่ล็อกอิน → หน้าแนะนำ
  if (runner) return <Feed runner={runner} />;
  const upcoming = await listPublicEvents({});

  return (
    <main className="mx-auto max-w-3xl px-4 pb-16">
      {/* Hero: BIB คือสิ่งแรกที่เห็น — พื้นกรมท่าเสมอ (ทั้งสองโหมด) ให้เหมือนโลโก้ */}
      <section className="-mx-4 mb-10 bg-navy px-4 py-10 text-[#f3f2ec] md:rounded-b-[28px] md:py-14 [[data-theme=dark]_&]:border-b [[data-theme=dark]_&]:border-bone-2 [[data-theme=dark]_&]:bg-surface">
        <div className="mx-auto grid max-w-3xl items-center gap-8 md:grid-cols-[1.1fr_1fr]">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-md bg-lime px-2.5 py-1 text-xs font-semibold text-navy">
              <LogoMark size={14} className="text-navy" /> Runner ID ของคุณ ฟรี
            </div>
            <h1 className="text-[2.9rem] font-bold leading-[0.95] md:text-[3.6rem]">
              เบอร์เดียว
              <br />
              ทุกสนามที่คุณวิ่ง
            </h1>
            <p className="mt-4 max-w-md text-lg text-[#d6dbee]">
              สมัครงานวิ่ง เก็บทั้งการซ้อมและผลแข่งไว้ที่เดียว และชวนเพื่อนออกไปวิ่งด้วยกันได้ภายในนาทีเดียว
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              {runner ? (
                <Link href="/events/new" className="rounded-full bg-lime px-5 py-3 font-semibold text-navy">
                  {m.events.create}
                </Link>
              ) : (
                <Link href="/register" className="rounded-full bg-lime px-5 py-3 font-semibold text-navy">
                  รับ Runner ID ฟรี
                </Link>
              )}
              <Link href="/events" className="rounded-full bg-bib px-5 py-3 font-semibold text-navy">
                ดูงานวิ่ง
              </Link>
            </div>
          </div>
          <div className="mx-auto w-full max-w-xs rotate-[-2deg] md:max-w-sm">
            <BibCard
              runnerId="RK-000000"
              nickname="ชื่อของคุณ"
              handle="you"
              line="ตัวอย่าง"
              size="lg"
            />
          </div>
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-2xl font-bold">งานที่กำลังจะมาถึง</h2>
          <Link href="/events" className="inline-block py-1 text-sm font-semibold text-bib-ink">
            ดูทั้งหมด
          </Link>
        </div>
        {upcoming.length === 0 ? (
          <p className="rounded-[var(--radius-card)] border border-dashed border-ink/30 p-6 text-center text-smoke">
            ยังไม่มีงานเปิดรับ — สมัครแล้วเปิดนัดวิ่งแรกได้เลย
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {upcoming.slice(0, 4).map((e) => (
              <EventCard key={e.id} event={e} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
