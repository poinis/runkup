"use client";

import { useState } from "react";
import { turnArrow, turnLabel, type RouteGuide } from "@/lib/ops-turns";

type Item = { distanceId: number; label: string; guide: RouteGuide | null; roadsAt: string | null };
const when = (s: string) => new Date(s).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });

// คำบรรยายเส้นทาง: ทางเลี้ยวทุกจุดพร้อมชื่อถนนจาก OpenStreetMap (ใช้ในหน้านำเสนอและตอนเล่นเส้นทาง)
export function RouteGuides({ eventId, initial, canEdit }: { eventId: number; initial: Item[]; canEdit: boolean }) {
  const [items, setItems] = useState(initial);
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (!items.length) return null;
  return (
    <section className="mt-4 rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
      <h2 className="text-lg font-bold">คำบรรยายเส้นทาง</h2>
      <p className="text-sm text-ink-2">ระบบหาทางเลี้ยวจากรูปเส้นทาง และเติมชื่อถนนจาก OpenStreetMap ใช้ในหมวด &quot;เส้นทาง&quot; ของหน้านำเสนอ และบอกทางเลี้ยวถัดไปตอนเล่นเส้นทาง ชื่อถนนดึงให้อัตโนมัติหลังบันทึกเส้นทาง</p>
      {err ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {err}
        </p>
      ) : null}
      <div className="mt-3 space-y-3">
        {items.map((it) => {
          const g = it.guide;
          return (
            <details key={it.distanceId} className="rounded-xl bg-surface-2 p-3" open={items.length === 1}>
              <summary className="cursor-pointer">
                <b>{it.label}</b>{" "}
                <span className="text-sm text-smoke">
                  {g ? `${g.total.toFixed(2)} กม. · เลี้ยว ${g.turns.length} ครั้ง · ` : ""}
                  {it.roadsAt ? `ชื่อถนนดึงเมื่อ ${when(it.roadsAt)}` : "ยังไม่มีชื่อถนน"}
                </span>
              </summary>
              {canEdit ? (
                <button
                  type="button"
                  disabled={busy === it.distanceId}
                  onClick={async () => {
                    setBusy(it.distanceId);
                    setErr(null);
                    try {
                      const r = await fetch(`/api/v1/ops/events/${eventId}/routes/${it.distanceId}/roads`, { method: "POST" });
                      const j = await r.json();
                      if (!r.ok) throw new Error(j?.error?.message ?? "ดึงชื่อถนนไม่สำเร็จ");
                      setItems((xs) => xs.map((x) => (x.distanceId === it.distanceId ? { ...x, guide: j.data.guide, roadsAt: j.data.roadsAt } : x)));
                    } catch (e) {
                      setErr(e instanceof Error ? e.message : "ดึงชื่อถนนไม่สำเร็จ");
                    } finally {
                      setBusy(null);
                    }
                  }}
                  className="mt-2 h-9 rounded-full border border-bone-2 bg-surface px-3 text-sm font-semibold"
                >
                  {busy === it.distanceId ? "กำลังดึงชื่อถนน…" : it.roadsAt ? "ดึงชื่อถนนใหม่" : "ดึงชื่อถนน"}
                </button>
              ) : null}
              {g ? (
                <ol className="mt-2 space-y-1 text-sm">
                  <li>
                    🏁 ปล่อยตัว{g.start.road ? ` ที่ ${g.start.road}` : ""} มุ่งหน้าทิศ{g.start.compass}
                  </li>
                  {g.turns.map((t, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="w-14 shrink-0 tabular-nums text-smoke">กม. {t.km.toFixed(1)}</span>
                      <span>
                        <span aria-hidden="true">{turnArrow(t)}</span> {turnLabel(t)}
                        {t.roads.length >= 2 ? <span className="text-smoke"> · แยก {t.roads[0]} × {t.roads[1]}</span> : null}
                      </span>
                    </li>
                  ))}
                  <li>
                    🏁 เส้นชัย {g.total.toFixed(2)} กม.{g.finish.road ? ` ที่ ${g.finish.road}` : ""}
                    {g.loop ? " (จุดเดียวกับปล่อยตัว)" : ""}
                  </li>
                </ol>
              ) : null}
              <p className="mt-2 text-xs text-smoke">ชื่อถนน © ผู้ร่วมสร้าง OpenStreetMap</p>
            </details>
          );
        })}
      </div>
    </section>
  );
}
