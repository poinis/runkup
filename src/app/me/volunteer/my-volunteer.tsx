"use client";

import Link from "next/link";
import { useRef, useState } from "react";

type Item = {
  id: number;
  status: string;
  teamName?: string | null;
  event: { id: number; slug: string; title: string; startsAt: string; locationName: string; info: string | null };
  station: { code: string | null; name: string; shiftStart: string | null; shiftEnd: string | null; lat: number; lng: number } | null;
  prefs: { rank: number; code: string | null; name: string }[];
  reportAt: string;
  cancelDeadline: string;
  canCancel: boolean;
  lateCancel: boolean;
  canCheckin: boolean;
  checkinOpensAt: string;
  pay: { amount: number; paidAt: string | null; slipUrl: string | null } | null;
};
type Stats = { came: number; onTime: number; late: number; noShow: number; cancelledLate: number };
type Bank = { name: string | null; account: string | null; holder: string | null; qrUrl: string | null };
type Data = { items: Item[]; stats: Stats; bank: Bank };

const STATUS: Record<string, [string, string]> = {
  pending: ["รอผู้จัดยืนยัน", "bg-bib-soft text-ink"],
  confirmed: ["ยืนยันแล้ว", "bg-track-soft text-track-2"],
  cancelled: ["ยกเลิกแล้ว", "bg-bone-2 text-smoke"],
  cancelled_late: ["ยกเลิกกระชั้น", "bg-danger-soft text-danger"],
  rejected: ["ผู้จัดยังรับไม่ได้", "bg-bone-2 text-smoke"],
};
const when = (s: string) => new Date(s).toLocaleString("th-TH", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const j = (await res.json().catch(() => null)) as { data?: T; error?: { message: string } } | null;
  if (!res.ok || !j?.data) throw new Error(j?.error?.message ?? "ไม่สำเร็จ");
  return j.data;
}

export function MyVolunteer({ initial }: { initial: Data }) {
  const [data, setData] = useState(initial);
  const [err, setErr] = useState<string | null>(null);
  const reload = async () => setData(await call<Data>("GET", "/api/v1/me/volunteer"));
  const S = data.stats;
  const upcoming = data.items.filter((i) => new Date(i.reportAt).getTime() > Date.now() - 12 * 3_600_000 && ["pending", "confirmed"].includes(i.status));
  const past = data.items.filter((i) => !upcoming.includes(i));

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-4 gap-2 text-center">
        {[
          [S.came, "งานที่มาช่วย"],
          [S.onTime, "มาตรงเวลา"],
          [S.cancelledLate, "ยกเลิกกระชั้น"],
          [S.noShow, "ไม่มา"],
        ].map(([v, l]) => (
          <div key={l} className="rounded-[var(--radius-card)] border border-bone-2 bg-surface px-2 py-2">
            <div className="font-display text-2xl font-bold tabular-nums">{v}</div>
            <div className="text-xs text-smoke">{l}</div>
          </div>
        ))}
      </section>
      {err ? (
        <p role="alert" className="text-sm text-danger">
          {err}
        </p>
      ) : null}

      {data.items.length === 0 ? (
        <p className="rounded-[var(--radius-card)] border border-dashed border-ink/30 p-6 text-center text-smoke">
          ยังไม่เคยสมัครอาสา งานที่เปิดรับจะมีปุ่ม &quot;รับสมัครอาสาสมัคร&quot; ในหน้างาน{" "}
          <Link href="/events" className="font-medium text-track underline">
            ดูงานวิ่ง
          </Link>
        </p>
      ) : null}

      {upcoming.length ? (
        <section className="space-y-3">
          <h2 className="text-lg font-bold">งานที่กำลังจะถึง</h2>
          {upcoming.map((i) => (
            <Card key={i.id} i={i} onError={setErr} onChange={reload} />
          ))}
        </section>
      ) : null}
      {past.length ? (
        <section className="space-y-3">
          <h2 className="text-lg font-bold">ที่ผ่านมา</h2>
          {past.map((i) => (
            <Card key={i.id} i={i} onError={setErr} onChange={reload} />
          ))}
        </section>
      ) : null}

      <BankForm bank={data.bank} onSaved={(bank) => setData((d) => ({ ...d, bank }))} />
    </div>
  );
}

function Card({ i, onError, onChange }: { i: Item; onError: (s: string | null) => void; onChange: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [s, tone] = STATUS[i.status] ?? [i.status, "bg-bone-2"];
  async function checkin() {
    setBusy(true);
    onError(null);
    try {
      const r = await call<{ eventId: number; crewId: number; token: string }>("POST", `/api/v1/me/volunteer/${i.id}/checkin`);
      window.location.href = `/ops/c/${r.eventId}#t=${encodeURIComponent(r.token)}&c=${r.crewId}`;
    } catch (e) {
      onError(e instanceof Error ? e.message : "ไม่สำเร็จ");
      setBusy(false);
    }
  }
  async function cancel() {
    const warn = i.lateCancel ? "\nเลยเส้นตายแล้ว จะนับเป็นยกเลิกกระชั้นในสถิติของคุณ" : "";
    const reason = prompt(`ยกเลิกการเป็นอาสา ${i.event.title}?${warn}\nเหตุผล (ไม่บังคับ)`, "");
    if (reason === null) return;
    setBusy(true);
    onError(null);
    try {
      await call("POST", `/api/v1/me/volunteer/${i.id}/cancel`, { reason: reason || null });
      await onChange();
    } catch (e) {
      onError(e instanceof Error ? e.message : "ไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link href={`/e/${i.event.slug}`} className="font-semibold underline-offset-2 hover:underline">
            {i.event.title}
          </Link>
          <p className="text-sm text-smoke">
            {when(i.event.startsAt)} · {i.event.locationName}
            {i.teamName ? ` · ดูแลโดย ${i.teamName}` : ""}
          </p>
        </div>
        <span className={`shrink-0 rounded px-2 py-0.5 text-xs font-semibold ${tone}`}>{s}</span>
      </div>
      {i.station ? (
        <p className="mt-2">
          จุด <b>{i.station.code ? `${i.station.code} · ` : ""}
          {i.station.name}</b>
          <span className="block text-sm text-ink-2">
            รายงานตัว {when(i.reportAt)}
            {i.station.shiftEnd ? ` · ถึง ${i.station.shiftEnd}` : ""} ·{" "}
            <a href={`https://www.google.com/maps/dir/?api=1&destination=${i.station.lat},${i.station.lng}`} target="_blank" rel="noreferrer" className="underline">
              นำทาง
            </a>
          </span>
        </p>
      ) : i.status === "pending" ? (
        <p className="mt-2 text-sm text-ink-2">ตำแหน่งที่เลือก: {i.prefs.map((p) => `${p.rank}. ${p.code ? `${p.code} ` : ""}${p.name}`).join(" · ")}</p>
      ) : i.status === "confirmed" ? (
        <p className="mt-2 text-sm text-ink-2">ผู้จัดยังไม่ได้ลงจุดให้คุณ</p>
      ) : null}
      {i.pay ? (
        <p className="mt-2 text-sm">
          ค่าตอบแทน {i.pay.amount.toLocaleString("th-TH")} บาท · {i.pay.paidAt ? "โอนแล้ว" : "รอโอน"}
          {i.pay.slipUrl ? (
            <>
              {" "}
              ·{" "}
              <a href={i.pay.slipUrl} target="_blank" rel="noreferrer" className="font-semibold underline">
                ดูสลิป
              </a>
            </>
          ) : null}
        </p>
      ) : null}
      {i.status === "confirmed" || i.canCancel ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {i.status === "confirmed" && i.station ? (
            i.canCheckin ? (
              <button type="button" disabled={busy} onClick={checkin} className="h-11 rounded-full bg-track px-5 font-semibold text-primary-fg">
                เช็กอินที่จุด
              </button>
            ) : (
              <span className="text-sm text-smoke">เช็กอินได้ในวันงานตั้งแต่ {i.checkinOpensAt} น.</span>
            )
          ) : null}
          {i.canCancel ? (
            <button type="button" disabled={busy} onClick={cancel} className="h-11 rounded-full border border-bone-2 px-4 text-sm font-semibold">
              ยกเลิก
            </button>
          ) : null}
          {i.canCancel && i.status === "confirmed" ? (
            <span className="text-xs text-smoke">{i.lateCancel ? "เลยเส้นตายยกเลิกแล้ว" : `ยกเลิกได้ถึง ${when(i.cancelDeadline)}`}</span>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

function BankForm({ bank, onSaved }: { bank: Bank; onSaved: (b: Bank) => void }) {
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  return (
    <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
      <h2 className="text-lg font-bold">บัญชีรับค่าตอบแทน</h2>
      <p className="text-sm text-smoke">เห็นเฉพาะผู้จัดงานที่ยืนยันให้คุณเป็นอาสา เลขบัญชีเก็บแบบเข้ารหัส</p>
      <form
        className="mt-3 grid gap-2 sm:grid-cols-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          try {
            const r = await call<{ bank: Bank }>("PUT", "/api/v1/me/bank", { name: String(f.get("name") || "") || null, account: String(f.get("account") || "") || null, holder: String(f.get("holder") || "") || null });
            onSaved(r.bank);
            setMsg({ kind: "ok", text: "บันทึกแล้ว" });
          } catch (er) {
            setMsg({ kind: "err", text: er instanceof Error ? er.message : "ไม่สำเร็จ" });
          }
        }}
      >
        <label className="text-sm">
          ธนาคาร
          <input name="name" defaultValue={bank.name ?? ""} maxLength={60} className="mt-1 h-10 w-full rounded-lg border border-bone-2 bg-surface px-2" />
        </label>
        <label className="text-sm">
          เลขบัญชี / พร้อมเพย์
          <input name="account" defaultValue={bank.account ?? ""} inputMode="numeric" maxLength={40} className="mt-1 h-10 w-full rounded-lg border border-bone-2 bg-surface px-2" />
        </label>
        <label className="text-sm">
          ชื่อบัญชี
          <input name="holder" defaultValue={bank.holder ?? ""} maxLength={100} className="mt-1 h-10 w-full rounded-lg border border-bone-2 bg-surface px-2" />
        </label>
        <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
          <button type="submit" className="h-10 rounded-full bg-navy px-5 text-sm font-semibold text-[#f3f2ec]">
            บันทึกบัญชี
          </button>
          <button type="button" onClick={() => file.current?.click()} className="h-10 rounded-full border border-bone-2 px-4 text-sm font-semibold">
            {bank.qrUrl ? "เปลี่ยนรูป QR" : "แนบรูป QR รับเงิน"}
          </button>
          {bank.qrUrl ? (
            <a href={bank.qrUrl} target="_blank" rel="noreferrer" className="text-sm underline">
              ดู QR
            </a>
          ) : null}
          <input
            ref={file}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const fd = new FormData();
              fd.append("qr", f);
              const res = await fetch("/api/v1/me/bank", { method: "POST", body: fd });
              const j = await res.json().catch(() => null);
              if (res.ok) {
                onSaved(j.data.bank);
                setMsg({ kind: "ok", text: "บันทึกรูป QR แล้ว" });
              } else setMsg({ kind: "err", text: j?.error?.message ?? "อัปโหลดไม่สำเร็จ" });
            }}
          />
        </div>
        {msg ? (
          <p role={msg.kind === "err" ? "alert" : "status"} className={`text-sm sm:col-span-3 ${msg.kind === "err" ? "text-danger" : "text-track"}`}>
            {msg.text}
          </p>
        ) : null}
      </form>
    </section>
  );
}
