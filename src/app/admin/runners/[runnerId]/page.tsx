import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { adminRunnerDetail } from "@/services/admin-runner";
import { getRunnerByRunnerId } from "@/services/runners";
import { currentRunner } from "@/services/sessions";
import { AdminAction } from "../../admin-action";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "รายละเอียดนักวิ่ง · Admin" };

const REG: Record<string, string> = { pending_payment: "รอชำระ", pending_review: "รอตรวจสลิป", confirmed: "ยืนยันแล้ว", cancelled: "ยกเลิก", expired: "หมดเวลา", rejected: "ไม่ผ่าน" };
const VOL: Record<string, string> = { pending: "รออนุมัติ", confirmed: "ยืนยันแล้ว", cancelled: "ยกเลิกเอง", cancelled_late: "ยกเลิกกระชั้น", rejected: "ไม่รับ" };
const PROVIDER: Record<string, string> = { email: "อีเมล", line: "LINE", google: "Google" };
const LANG: Record<string, string> = { th: "ไทย", en: "อังกฤษ", ja: "ญี่ปุ่น", "zh-Hant": "จีน" };
const GENDER: Record<string, string> = { male: "ชาย", female: "หญิง", other: "อื่นๆ" };
const ACTION: Record<string, string> = { view_runner: "เปิดดูรายละเอียด", suspend_runner: "ระงับบัญชี", unsuspend_runner: "ยกเลิกระงับ" };

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] gap-2 py-1.5 text-sm">
      <dt className="text-smoke">{k}</dt>
      <dd className="min-w-0 break-words">{children ?? "–"}</dd>
    </div>
  );
}
function Card({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

export default async function AdminRunnerPage({ params }: { params: Promise<{ runnerId: string }> }) {
  const { runnerId } = await params;
  const admin = await currentRunner();
  if (!admin) redirect(`/login?next=/admin/runners/${runnerId}`);
  if (!admin.isAdmin) notFound();
  const target = await getRunnerByRunnerId(runnerId);
  if (!target) notFound();
  const d = await adminRunnerDetail(admin, target);
  const r = d.runner;
  const L = d.line;
  const age = r.birthDate ? Math.floor((Date.now() - new Date(r.birthDate).getTime()) / (365.25 * 86_400_000)) : null;

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <p className="text-sm text-smoke">
        <Link href="/admin/runners" className="underline">
          นักวิ่งทั้งหมด
        </Link>
      </p>
      <div className="flex flex-wrap items-center gap-4">
        {r.avatarUrl || L?.pictureUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={r.avatarUrl ?? L!.pictureUrl!} alt="" className="h-16 w-16 rounded-full object-cover" />
        ) : (
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-surface-2 text-2xl font-bold" aria-hidden="true">
            {r.nickname.slice(0, 1)}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold leading-tight">
            {r.fullName} <span className="text-base font-medium text-smoke">({r.nickname})</span>
          </h1>
          <p className="text-sm text-smoke">
            {r.runnerId} ·{" "}
            <Link href={`/@${r.handle}`} className="underline">
              @{r.handle}
            </Link>
            {r.isAdmin ? <span className="ml-2 rounded bg-track px-1.5 py-0.5 text-[10px] text-primary-fg">ADMIN</span> : null}
            {r.suspendedAt ? <span className="ml-2 rounded bg-danger-strong px-1.5 py-0.5 text-[10px] text-white">ระงับแล้ว</span> : null}
          </p>
        </div>
        {r.suspendedAt ? (
          <AdminAction url={`/api/v1/admin/runners/${r.runnerId}/unsuspend`} label="ยกเลิกระงับ" />
        ) : admin.id !== target.id ? (
          <AdminAction url={`/api/v1/admin/runners/${r.runnerId}/suspend`} label="ระงับบัญชี" danger askNote />
        ) : null}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="ข้อมูลส่วนตัว">
          <dl className="divide-y divide-bone-2">
            <Row k="เบอร์โทร">
              <a href={`tel:${r.phone}`} className="underline">
                {r.phone}
              </a>
            </Row>
            <Row k="วันเกิด">{r.birthDate ? `${fmtDate(new Date(r.birthDate))}${age != null ? ` (${age} ปี)` : ""}` : null}</Row>
            <Row k="เพศ">{GENDER[r.gender] ?? r.gender}</Row>
            <Row k="จังหวัด">{r.province}</Row>
            <Row k="เลขบัตรประชาชน">{d.private.nationalId}</Row>
            <Row k="กรุ๊ปเลือด">{d.private.bloodType}</Row>
            <Row k="ผู้ติดต่อฉุกเฉิน">{d.private.emergencyName ? `${d.private.emergencyName} · ${d.private.emergencyPhone ?? ""}` : null}</Row>
            <Row k="ไซซ์เสื้อ">{d.private.defaultShirtSize}</Row>
            <Row k="บัญชีรับเงินอาสา">{d.private.hasBank ? "มี (ดูได้เฉพาะผู้จัดที่จ้าง)" : "ไม่มี"}</Row>
          </dl>
        </Card>
        <Card title="บัญชีและการใช้งาน">
          <dl className="divide-y divide-bone-2">
            <Row k="สมัครเมื่อ">{fmtDateTime(r.createdAt)}</Row>
            <Row k="เข้าใช้ล่าสุด">{d.stats.lastSeen ? fmtDateTime(d.stats.lastSeen) : null}</Row>
            <Row k="session ที่ใช้อยู่">{d.stats.activeSessions}</Row>
            <Row k="วิธีเข้าสู่ระบบ">
              {d.logins.map((l) => (
                <span key={l.provider} className="block">
                  {PROVIDER[l.provider] ?? l.provider}
                  {l.provider === "email" ? ` · ${l.id}` : ""}
                  {l.lastLoginAt ? <span className="text-smoke"> · ล่าสุด {fmtDateTime(l.lastLoginAt)}</span> : null}
                </span>
              ))}
            </Row>
            <Row k="Strava">{d.strava ? `ผูกแล้ว (athlete ${d.strava.athleteId})` : "ไม่ได้ผูก"}</Row>
            <Row k="โปรไฟล์">{r.profileHidden ? "ซ่อน" : "สาธารณะ"}</Row>
            <Row k="แจ้งเตือน">{[r.notifyEmail ? "อีเมล" : null, r.notifySocialLine ? "LINE โซเชียล" : null].filter(Boolean).join(" · ") || "ปิดหมด"}</Row>
            <Row k="กิจกรรม">
              ซ้อม {d.stats.activities} ครั้ง ({d.stats.activityKm} กม.){d.stats.lastActivity ? ` · ล่าสุด ${fmtDate(d.stats.lastActivity)}` : ""} · ผลงาน {d.stats.records} · ผู้ติดตาม {d.stats.followers} · ติดตาม {d.stats.following}
            </Row>
          </dl>
        </Card>
      </div>

      <Card title="ข้อมูล LINE" right={L ? <AdminAction url={`/api/v1/admin/runners/${r.runnerId}/line-refresh`} label="ดึงข้อมูลล่าสุด" /> : null}>
        {L ? (
          <div className="flex gap-4">
            {L.pictureUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={L.pictureUrl} alt="" className="h-14 w-14 shrink-0 rounded-full object-cover" />
            ) : null}
            <dl className="min-w-0 flex-1 divide-y divide-bone-2">
              <Row k="ชื่อใน LINE">{L.displayName}</Row>
              <Row k="สถานะ">{L.statusMessage}</Row>
              <Row k="ภาษา">{L.language ? (LANG[L.language] ?? L.language) : null}</Row>
              <Row k="อีเมล LINE">{L.email}</Row>
              <Row k="เพื่อน LINE OA">{L.friend == null ? "ไม่ทราบ" : L.friend ? "เป็นเพื่อน (รับแจ้งเตือนได้)" : "ไม่ได้เป็นเพื่อน/บล็อก"}</Row>
              <Row k="LINE userId">
                <code className="text-xs">{L.userId}</code>
              </Row>
              <Row k="ผูกเมื่อ">{fmtDateTime(L.linkedAt)}</Row>
              <Row k="อัปเดตข้อมูล">{L.profileAt ? fmtDateTime(L.profileAt) : "ยังไม่เคยดึง"}</Row>
            </dl>
          </div>
        ) : (
          <p className="text-sm text-smoke">ไม่ได้ผูก LINE</p>
        )}
      </Card>

      <Card title={`การสมัครงาน (${d.registrations.length})`}>
        {d.registrations.length ? (
          <ul className="divide-y divide-bone-2 text-sm">
            {d.registrations.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-x-2 py-2">
                <Link href={`/e/${g.slug}`} className="font-semibold underline-offset-2 hover:underline">
                  {g.title}
                </Link>
                <span className="text-smoke">{fmtDate(g.startsAt)}</span>
                {g.distance ? <span>· {g.distance}</span> : null}
                <span>· {REG[g.status] ?? g.status}</span>
                {g.bib ? <span>· BIB {g.bib}</span> : null}
                {g.total ? <span className="text-smoke">· {g.total.toLocaleString("th-TH")}฿</span> : null}
                {g.checkedInAt ? <span className="text-track">· เช็กอินแล้ว</span> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-smoke">ยังไม่เคยสมัคร</p>
        )}
      </Card>

      {d.volunteering.length ? (
        <Card title={`งานอาสา (${d.volunteering.length})`}>
          <ul className="divide-y divide-bone-2 text-sm">
            {d.volunteering.map((v) => (
              <li key={v.id} className="flex flex-wrap gap-x-2 py-2">
                <span className="font-semibold">{v.title}</span>
                <span className="text-smoke">{fmtDate(v.startsAt)}</span>
                <span>· {VOL[v.status] ?? v.status}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card title="ประวัติแอดมิน">
        <ul className="text-xs text-smoke">
          {d.audit.map((a) => (
            <li key={a.id}>
              {fmtDateTime(a.createdAt)} · {ACTION[a.action] ?? a.action}
              {a.note ? ` · ${a.note}` : ""}
            </li>
          ))}
        </ul>
        <p className="mt-1 text-xs text-smoke">การเปิดหน้านี้ถูกบันทึกทุกครั้ง</p>
      </Card>
    </main>
  );
}
