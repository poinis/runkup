"use client";

import Link from "next/link";
import { useState } from "react";
import { STATION_KINDS, type StationKind } from "@/lib/ops-stations";

type Pos = { id: number; code: string | null; name: string; kind: string; kmMark: number | null; shiftStart: string | null; shiftEnd: string | null; left: number };
const STATUS: Record<string, string> = { pending: "รอผู้จัดยืนยัน", confirmed: "ยืนยันแล้ว", cancelled: "ยกเลิกแล้ว", cancelled_late: "ยกเลิกแล้ว", rejected: "ผู้จัดยังรับไม่ได้" };

export function VolunteerApply({ eventId, slug, accepting, loggedIn, mine, positions, teams = [] }: { eventId: number; slug: string; accepting: boolean; loggedIn: boolean; mine: { id: number; status: string } | null; positions: Pos[]; teams?: { id: number; name: string; about: string | null }[] }) {
  const [picked, setPicked] = useState<number[]>([]);
  const [note, setNote] = useState("");
  const [share, setShare] = useState(false);
  const [teamId, setTeamId] = useState<number | null>(teams.length === 1 ? teams[0].id : null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ status: string; firstTime?: boolean; station: { code: string | null; name: string } | null } | null>(null);

  if (done || (mine && ["pending", "confirmed"].includes(mine.status)))
    return (
      <section className="mt-5 rounded-[var(--radius-card)] border border-lime-ink/40 bg-lime-soft px-5 py-4 text-lime-ink" role="status">
        <p className="font-semibold">
          {done
            ? done.status === "confirmed"
              ? `ได้ตำแหน่ง ${done.station?.code ? `${done.station.code} · ` : ""}${done.station?.name ?? ""} แล้ว`
              : done.firstTime ? "ส่งใบสมัครแล้ว ครั้งแรกกับผู้จัดรายนี้ต้องรอผู้จัดยืนยันก่อน ครั้งต่อไปจะได้ตำแหน่งทันทีถ้างานเปิดอนุมัติอัตโนมัติ" : "ส่งใบสมัครแล้ว รอผู้จัดยืนยัน"
            : `คุณสมัครงานนี้แล้ว · ${STATUS[mine!.status]}`}
        </p>
        <Link href="/me/volunteer" className="mt-2 inline-block font-semibold underline">
          ไปที่งานอาสาของฉัน
        </Link>
      </section>
    );
  if (mine?.status === "rejected") return <p className="mt-5 rounded-xl bg-surface-2 px-4 py-3">ผู้จัดยังรับใบสมัครของคุณในงานนี้ไม่ได้ ติดต่อผู้จัดงานถ้ามีคำถาม</p>;
  if (!accepting) return <p className="mt-5 rounded-xl bg-surface-2 px-4 py-3">ปิดรับอาสาสมัครแล้ว</p>;
  if (!positions.length) return <p className="mt-5 rounded-xl bg-surface-2 px-4 py-3">ผู้จัดยังไม่ได้เปิดตำแหน่งให้สมัคร</p>;

  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < 3 ? [...p, id] : p));
  return (
    <form
      className="mt-5 space-y-4"
      onSubmit={async (ev) => {
        ev.preventDefault();
        setBusy(true);
        setErr(null);
        try {
          const res = await fetch(`/api/v1/events/${eventId}/volunteer`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prefs: picked, note: note || null, teamId }) });
          const j = await res.json();
          if (!res.ok) throw new Error(j?.error?.message ?? "สมัครไม่สำเร็จ");
          if (share) await fetch("/api/v1/me/volunteer/directory", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ on: true }) }).catch(() => {});
          setDone(j.data);
        } catch (e) {
          setErr(e instanceof Error ? e.message : "สมัครไม่สำเร็จ");
        } finally {
          setBusy(false);
        }
      }}
    >
      {teams.length > 1 ? (
        <fieldset>
          <legend className="font-semibold">สมัครกับทีมอาสา</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {teams.map((t) => (
              <label key={t.id} className={`flex cursor-pointer items-start gap-2 rounded-2xl border-2 px-4 py-3 focus-within:ring-2 focus-within:ring-track ${teamId === t.id ? "border-track bg-lime-soft/50" : "border-bone-2 bg-surface"}`}>
                <input type="radio" name="team" checked={teamId === t.id} onChange={() => setTeamId(t.id)} className="mt-1 accent-track" />
                <span>
                  <b>{t.name}</b>
                  {t.about ? <span className="block text-sm text-smoke">{t.about}</span> : null}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <fieldset>
        <legend className="font-semibold">เลือกตำแหน่งที่อยากช่วย เรียงตามที่อยากได้ (สูงสุด 3)</legend>
        <ul className="mt-2 space-y-2">
          {positions.map((p) => {
            const k = STATION_KINDS[(p.kind as StationKind) in STATION_KINDS ? (p.kind as StationKind) : "other"];
            const rank = picked.indexOf(p.id) + 1;
            return (
              <li key={p.id}>
                <label className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 px-4 py-3 focus-within:ring-2 focus-within:ring-track ${rank ? "border-track bg-lime-soft/50" : "border-bone-2 bg-surface"}`}>
                  <input type="checkbox" checked={rank > 0} onChange={() => toggle(p.id)} disabled={!rank && picked.length >= 3} className="sr-only" />
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-display font-bold ${rank ? "bg-track text-primary-fg" : "bg-surface-2 text-smoke"}`} aria-hidden="true">
                    {rank || k.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">
                      {p.code ? `${p.code} · ` : ""}
                      {p.name}
                    </span>
                    <span className="block text-sm text-smoke">
                      {k.label}
                      {p.kmMark != null && !p.name.includes("กม.") ? ` · กม. ${p.kmMark}` : ""}
                      {p.shiftStart ? ` · ${p.shiftStart}–${p.shiftEnd ?? ""}` : ""}
                    </span>
                  </span>
                  <span className={`shrink-0 text-sm ${p.left ? "text-ink-2" : "text-smoke"}`}>{p.left ? `ว่าง ${p.left}` : "เต็มแล้ว"}</span>
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>
      <label className="block">
        <span className="text-sm font-semibold">ข้อความถึงผู้จัด (ถ้ามี)</span>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} placeholder="เช่น มีประสบการณ์จุดน้ำ มีรถมาเอง" className="mt-1 w-full rounded-xl border border-bone-2 bg-surface p-3" />
      </label>
      {loggedIn ? (
        <label className="flex items-start gap-2 text-sm text-ink-2">
          <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} className="mt-1 h-4 w-4 accent-track" />
          <span>ให้ทีมอาสาอื่นบน RunKup เห็นโปรไฟล์อาสาของฉัน (ชื่อ ชื่อเล่น จังหวัด รูป เบอร์ และสถิติการช่วยงาน ไม่รวมบัญชีและค่าตอบแทน) เพื่อชวนไปช่วยงานอื่น ยกเลิกได้ที่หน้างานอาสาของฉัน</span>
        </label>
      ) : null}
      {err ? (
        <p role="alert" className="text-sm text-danger">
          {err}
        </p>
      ) : null}
      {loggedIn ? (
        <button type="submit" disabled={busy || !picked.length || (teams.length > 1 && !teamId)} className="h-12 w-full rounded-full bg-track font-semibold text-primary-fg disabled:opacity-40">
          {busy ? "กำลังส่ง…" : `สมัครอาสา${picked.length ? ` (${picked.length} ตำแหน่ง)` : ""}`}
        </button>
      ) : (
        <Link href={`/login?next=${encodeURIComponent(`/e/${slug}/volunteer`)}`} className="block h-12 rounded-full bg-track pt-3 text-center font-semibold text-primary-fg">
          เข้าสู่ระบบเพื่อสมัคร
        </Link>
      )}
    </form>
  );
}
