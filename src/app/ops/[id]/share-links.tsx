"use client";

import { useState } from "react";
import { CopyLink } from "./copy-link";

type Link = { id: number; label: string; pages: string[]; teams: string[] | null; url: string; createdAt: string; revokedAt: string | null; lastUsedAt: string | null; uses: number };
type Team = { key: string; name: string; color: string };
const PAGES: [string, string, string][] = [
  ["present", "นำเสนอ", "บินชมเส้นทางและจุด เห็นชื่อทีมงานประจำจุด"],
  ["control", "ห้องควบคุม", "สถานะเช็กอินทุกจุดแบบสด ไม่มีปุ่มสั่งการ ไม่เห็นเบอร์โทร"],
  ["plan", "คำนวณของ", "ตารางของใช้ต่อจุด และใบจัดของ"],
  ["supply", "ส่งของ", "ติ๊กส่งของถึงจุดได้ (สำหรับทีมส่งของ)"],
];
const when = (s: string) => new Date(s).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });

// ลิงก์ดูอย่างเดียว: ส่งให้คนที่ไม่มีบัญชี เลือกหน้าและฝ่ายที่เห็น ยกเลิกได้ทุกเมื่อ
export function ShareLinks({ eventId, initial, teams }: { eventId: number; initial: Link[]; teams: Team[] }) {
  const base = `/api/v1/ops/events/${eventId}/share-links`;
  const [links, setLinks] = useState(initial);
  const [open, setOpen] = useState(false);
  const [pages, setPages] = useState<string[]>(["control"]);
  const [picked, setPicked] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const active = links.filter((l) => !l.revokedAt);
  const teamName = (k: string) => teams.find((t) => t.key === k)?.name ?? k;
  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  return (
    <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-bold">ลิงก์ดูอย่างเดียว</h2>
          <p className="mt-1 text-sm text-ink-2">ส่งให้ผู้สนับสนุน หัวหน้าฝ่าย หรือทีมส่งของ เปิดได้โดยไม่ต้องมีบัญชี เลือกได้ว่าเห็นหน้าไหนและฝ่ายไหน ยกเลิกแล้วใช้ไม่ได้ทันที</p>
        </div>
        {!open ? (
          <button type="button" onClick={() => setOpen(true)} className="h-10 shrink-0 rounded-full bg-navy px-4 text-sm font-semibold text-[#f3f2ec]">
            สร้างลิงก์
          </button>
        ) : null}
      </div>

      {open ? (
        <form
          className="mt-3 space-y-3 rounded-xl bg-surface-2 p-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const label = String(new FormData(e.currentTarget).get("label") ?? "");
            setBusy(true);
            setErr(null);
            try {
              const r = await fetch(base, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ label, pages, teams: picked.length ? picked : null }) });
              const j = await r.json();
              if (!r.ok) throw new Error(j?.error?.message ?? "สร้างไม่สำเร็จ");
              setLinks((x) => [j.data.link, ...x]);
              setOpen(false);
              setPicked([]);
            } catch (er) {
              setErr(er instanceof Error ? er.message : "สร้างไม่สำเร็จ");
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="block text-sm font-semibold">
            ชื่อลิงก์ (ไว้จำว่าให้ใคร)
            <input name="label" required maxLength={60} placeholder="เช่น ผู้สนับสนุน, ทีมส่งน้ำ, หัวหน้าตำรวจ" className="mt-1 h-10 w-full rounded-lg border border-bone-2 bg-surface px-2 font-normal" />
          </label>
          <fieldset>
            <legend className="text-sm font-semibold">เห็นหน้าไหนบ้าง</legend>
            <div className="mt-1 grid gap-1.5 sm:grid-cols-2">
              {PAGES.map(([k, l, d]) => (
                <label key={k} className="flex items-start gap-2 rounded-lg bg-surface px-3 py-2 text-sm">
                  <input type="checkbox" checked={pages.includes(k)} onChange={() => setPages((p) => toggle(p, k))} className="mt-1 h-4 w-4 accent-track" />
                  <span>
                    <b>{l}</b>
                    <span className="block text-xs text-smoke">{d}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-sm font-semibold">เห็นจุดของฝ่ายไหน (ไม่เลือก = ทุกฝ่าย)</legend>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {teams.map((t) => (
                <label key={t.key} className="flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-sm">
                  <input type="checkbox" checked={picked.includes(t.key)} onChange={() => setPicked((p) => toggle(p, t.key))} className="h-4 w-4 accent-track" />
                  <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: t.color }} aria-hidden="true" />
                  {t.name}
                </label>
              ))}
            </div>
          </fieldset>
          {err ? (
            <p role="alert" className="text-sm text-danger">
              {err}
            </p>
          ) : null}
          <div className="flex gap-2">
            <button type="submit" disabled={busy || !pages.length} className="h-10 rounded-full bg-navy px-5 text-sm font-semibold text-[#f3f2ec] disabled:opacity-40">
              {busy ? "กำลังสร้าง…" : "สร้างลิงก์"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="h-10 rounded-full border border-bone-2 px-4 text-sm font-semibold">
              ยกเลิก
            </button>
          </div>
        </form>
      ) : null}

      {active.length ? (
        <ul className="mt-3 divide-y divide-bone-2">
          {active.map((l) => (
            <li key={l.id} className="py-3">
              <div className="flex flex-wrap items-center gap-x-2">
                <b>{l.label}</b>
                <span className="text-sm text-smoke">
                  {l.pages.map((p) => PAGES.find((x) => x[0] === p)?.[1] ?? p).join(", ")} · {l.teams ? l.teams.map(teamName).join(", ") : "ทุกฝ่าย"}
                </span>
              </div>
              <p className="break-all font-mono text-xs text-ink-2">{l.url}</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <CopyLink url={l.url} />
                <button
                  type="button"
                  onClick={async () => {
                    if (!confirm(`ยกเลิกลิงก์ "${l.label}"? คนที่เปิดอยู่จะดูต่อไม่ได้ทันที`)) return;
                    const r = await fetch(`${base}/${l.id}`, { method: "DELETE" });
                    if (r.ok) setLinks((x) => x.map((y) => (y.id === l.id ? { ...y, revokedAt: new Date().toISOString() } : y)));
                  }}
                  className="h-9 rounded-full border border-bone-2 px-3 text-sm font-semibold text-danger"
                >
                  ยกเลิกลิงก์
                </button>
                <span className="text-xs text-smoke">{l.uses ? `เปิดแล้ว ${l.uses} ครั้ง · ล่าสุด ${when(l.lastUsedAt!)}` : "ยังไม่มีคนเปิด"}</span>
              </div>
            </li>
          ))}
        </ul>
      ) : !open ? (
        <p className="mt-3 text-sm text-smoke">ยังไม่มีลิงก์</p>
      ) : null}
    </section>
  );
}
