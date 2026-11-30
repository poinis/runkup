"use client";

import { useState } from "react";
import { CopyLink } from "./copy-link";

// เปิด/ปิดลิงก์นำเสนอสาธารณะ + โค้ดฝังเว็บ (ผู้จัดเท่านั้น)
export function PublicLink({ eventId, initialUrl, canEdit }: { eventId: number; initialUrl: string | null; canEdit: boolean }) {
  const [url, setUrl] = useState(initialUrl);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function toggle(enable: boolean) {
    if (!enable && !confirm("ปิดลิงก์สาธารณะ? คนที่มีลิงก์เดิมจะเปิดไม่ได้อีก")) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch(`/api/v1/ops/events/${eventId}/public-link`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ enable }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j?.error?.message ?? "ทำรายการไม่สำเร็จ");
      setUrl(j.data?.url ?? j.url ?? null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }
  const embed = url ? `<iframe src="${url}" width="100%" height="600" style="border:0;border-radius:16px" allow="fullscreen" loading="lazy" title="เส้นทางและจุดบริการ"></iframe>` : "";
  return (
    <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-bold">นำเสนอเส้นทาง 3D</h2>
          <p className="mt-1 text-sm text-ink-2">บินชมทีละจุดและเล่นเส้นทางแบบ Strava ใช้ในห้องประชุมทีมงาน หรือเปิดลิงก์สาธารณะให้นักวิ่งดูเส้นทางกับจุดบริการ ลิงก์สาธารณะไม่แสดงชื่อทีมงานและจุดภายใน</p>
        </div>
        <a href={`/ops/${eventId}/present`} className="inline-flex h-10 shrink-0 items-center rounded-full bg-navy px-4 text-sm font-semibold text-[#f3f2ec]">
          เปิดโหมดนำเสนอ
        </a>
      </div>
      {url ? (
        <div className="mt-3 space-y-2">
          <p className="break-all font-mono text-sm">{url}</p>
          <div className="flex flex-wrap gap-2">
            <CopyLink url={url} />
            <a href={url} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center rounded-full border border-bone-2 bg-surface px-3 text-sm font-semibold">
              เปิดลิงก์สาธารณะ
            </a>
            {canEdit ? (
              <button type="button" disabled={busy} onClick={() => toggle(false)} className="h-9 rounded-full border border-bone-2 px-3 text-sm font-semibold text-danger">
                ปิดลิงก์
              </button>
            ) : null}
          </div>
          <label className="block text-sm font-semibold" htmlFor="ops-embed">
            โค้ดฝังในเว็บงาน
          </label>
          <textarea id="ops-embed" readOnly value={embed} rows={3} onFocus={(e) => e.currentTarget.select()} className="w-full rounded-xl border border-bone-2 bg-surface-2 p-2 font-mono text-xs" />
        </div>
      ) : canEdit ? (
        <button type="button" disabled={busy} onClick={() => toggle(true)} className="mt-3 h-9 rounded-full border border-bone-2 px-3 text-sm font-semibold">
          {busy ? "กำลังเปิด…" : "สร้างลิงก์สาธารณะ"}
        </button>
      ) : (
        <p className="mt-3 text-sm text-smoke">ยังไม่มีลิงก์สาธารณะ ผู้จัดเป็นคนสร้าง</p>
      )}
      {err ? <p role="alert" className="mt-2 text-sm text-danger">{err}</p> : null}
    </section>
  );
}
