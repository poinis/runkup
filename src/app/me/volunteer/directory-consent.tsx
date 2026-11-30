"use client";

import { useState } from "react";

type Consent = { on: boolean; at: string | null; outdated: boolean; text: string };

// การ์ดยินยอมแสดงโปรไฟล์อาสาให้ทีมอาสาบน RunKup — opt-in เปิด/ปิดเองได้ทุกเมื่อ
export function DirectoryConsent({ initial }: { initial: Consent }) {
  const [c, setC] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function set(on: boolean) {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch("/api/v1/me/volunteer/directory", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ on }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j?.error?.message ?? "ไม่สำเร็จ");
      setC(j.data);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "ไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">ให้ทีมอาสาชวนฉันไปช่วยงาน</h2>
          <p className="mt-1 text-sm text-ink-2">{c.text}</p>
          {c.outdated && !c.on ? <p className="mt-1 text-sm text-danger">ข้อความยินยอมมีการปรับปรุง โปรไฟล์ของคุณถูกซ่อนไว้จนกว่าจะยินยอมใหม่</p> : null}
        </div>
        <span className={`shrink-0 rounded px-2 py-0.5 text-xs font-semibold ${c.on ? "bg-track-soft text-track-2" : "bg-bone-2 text-smoke"}`}>{c.on ? "แสดงอยู่" : "ไม่แสดง"}</span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {c.on ? (
          <button type="button" disabled={busy} onClick={() => set(false)} className="h-10 rounded-full border border-bone-2 px-4 text-sm font-semibold">
            ยกเลิกการแสดงโปรไฟล์
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={() => set(true)} className="h-10 rounded-full bg-track px-4 text-sm font-semibold text-primary-fg">
            ยินยอมและแสดงโปรไฟล์
          </button>
        )}
        {c.on && c.at ? <span className="text-xs text-smoke">ยินยอมเมื่อ {new Date(c.at).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" })}</span> : null}
      </div>
      {err ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {err}
        </p>
      ) : null}
    </section>
  );
}
