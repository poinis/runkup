"use client";

import { useMemo, useState } from "react";
import { call, FromPool, Row, type App, type Station } from "@/app/ops/[id]/volunteers/volunteers-board";

// หน้าทีม: ใบสมัครที่ทีมดูแลในงานนี้ — ยืนยันลงจุด/ไม่รับ/คะแนน/ค่าตอบแทน/สลิป + เพิ่มจากคลังของทีม
export function TeamEventBoard({ base, poolHref, initial, stations }: { base: string; poolHref: string; initial: App[]; stations: Station[] }) {
  const [apps, setApps] = useState(initial);
  const [filter, setFilter] = useState<"pending" | "confirmed" | "other">(initial.some((a) => a.status === "pending") ? "pending" : "confirmed");
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const st = useMemo(() => new Map(stations.map((s) => [s.id, s])), [stations]);
  const reload = async () => setApps((await call<{ applications: App[] }>("GET", base)).applications);
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      await reload();
      if (ok) setMsg({ kind: "ok", text: ok });
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "ไม่สำเร็จ" });
    }
  };
  const inF = (a: App, f: typeof filter) => (f === "other" ? !["pending", "confirmed"].includes(a.status) : a.status === f);
  const list = apps.filter((a) => inF(a, filter));
  return (
    <div className="mt-4 space-y-4">
      <FromPool base={base} stations={stations} onAdded={() => run(async () => {}, "เพิ่มลงจุดแล้ว แจ้งอาสาทาง LINE/อีเมลแล้ว")} poolHref={poolHref} />
      <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-lg font-bold">ใบสมัครผ่านทีม</h2>
          {(["pending", "confirmed", "other"] as const).map((f) => (
            <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f} className={`h-9 rounded-full px-3 text-sm font-semibold ${filter === f ? "bg-navy text-[#f3f2ec]" : "border border-bone-2"}`}>
              {f === "pending" ? "รออนุมัติ" : f === "confirmed" ? "ยืนยันแล้ว" : "ยกเลิก/ไม่รับ"} {apps.filter((a) => inF(a, f)).length}
            </button>
          ))}
        </div>
        {msg ? (
          <p role={msg.kind === "err" ? "alert" : "status"} className={`mt-2 text-sm ${msg.kind === "err" ? "text-danger" : "text-track"}`}>
            {msg.text}
          </p>
        ) : null}
        {list.length ? (
          <ul className="mt-3 divide-y divide-bone-2">
            {list.map((a) => (
              <Row key={a.id} a={a} st={st} base={base} isOrganizer defaultPay={null} run={run} />
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-smoke">ไม่มีรายการ</p>
        )}
      </section>
    </div>
  );
}
