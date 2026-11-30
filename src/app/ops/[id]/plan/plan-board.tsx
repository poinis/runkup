"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { STATION_KINDS, type StationKind } from "@/lib/ops-stations";

type Row = {
  id: number;
  code: string | null;
  name: string;
  kind: string;
  kmMark: number | null;
  needCount: number;
  runnersThrough: number;
  through: { label: string; passes: number }[];
  cups?: number;
  cupsElec?: number;
  water_l?: number;
  elec_l?: number;
  bottles?: number;
  ice_kg?: number;
  tables?: number;
  tents?: number;
  bins?: number;
  bags?: number;
  vol?: number;
};
type Plan = {
  params: Record<string, number>;
  defaults: Record<string, readonly [number, string, string]>;
  saved: Record<string, number>;
  rows: Row[];
  totals: Record<string, number>;
  event: { runners: number; longestKm: number; waterPointsSuggested: number; medicalPointsSuggested: number; ambulances: number; medicBikes: number; toilets: number; photographers: number };
  missingWaterKm: number[];
  distances: { id: number; label: string; runners: number; runnersSource: "registrations" | "quota" | "none"; hasRoute: boolean }[];
};

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const j = (await res.json().catch(() => null)) as { data?: T; error?: { message: string } } | null;
  if (!res.ok || !j?.data) throw new Error(j?.error?.message ?? "ไม่สำเร็จ");
  return j.data;
}
const n = (v: number | undefined | null) => (v == null ? "–" : v.toLocaleString("th-TH"));
const SRC = { registrations: "ผู้สมัคร", quota: "โควตา", none: "ยังไม่มีตัวเลข" };

export function PlanBoard({ eventId, canEdit, initial, pages = null }: { eventId: number; canEdit: boolean; initial: Plan; pages?: string[] | null }) {
  const base = `/api/v1/ops/events/${eventId}`;
  const [plan, setPlan] = useState(initial);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [showParams, setShowParams] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const say = (kind: "ok" | "err", text: string) => {
    setMsg({ kind, text });
    window.setTimeout(() => setMsg((m) => (m?.text === text ? null : m)), 5000);
  };
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      say("err", e instanceof Error ? e.message : "ไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }
  const rows = useMemo(() => plan.rows.filter((r) => r.kind === "water" || r.kind === "medical"), [plan]);
  const groups = useMemo(() => {
    const g = new Map<string, [string, readonly [number, string, string]][]>();
    for (const [k, d] of Object.entries(plan.defaults)) g.set(d[2], [...(g.get(d[2]) ?? []), [k, d]]);
    return [...g.entries()];
  }, [plan.defaults]);
  const noRoute = plan.distances.filter((d) => !d.hasRoute);

  const T = plan.totals;
  const E = plan.event;
  return (
    <div className="space-y-4">
      <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
        <h2 className="text-lg font-bold">นักวิ่งที่ใช้คำนวณ</h2>
        <ul className="mt-2 flex flex-wrap gap-2">
          {plan.distances.map((d) => (
            <li key={d.id} className="rounded-xl bg-surface-2 px-3 py-2 text-sm">
              <span className="font-semibold">{d.label}</span> {n(d.runners)} คน <span className="text-smoke">({SRC[d.runnersSource]})</span>
              {!d.hasRoute ? <span className="ml-1 text-danger">· ยังไม่มีเส้นทาง</span> : null}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-sm text-smoke">นับจากผู้สมัครที่ยังถือที่ ถ้าระยะไหนยังไม่มีคนสมัครจะใช้โควตาแทน จำนวนนักวิ่งที่ผ่านแต่ละจุดนับจากเส้นทางจริง ทางไปกลับที่ผ่านจุดเดิมนับสองรอบ</p>
        {noRoute.length ? (
          <p className="mt-2 text-sm">
            ระยะที่ยังไม่มีเส้นทางจะไม่ถูกนับผ่านจุดใด{" "}
            <Link href={`/ops/${eventId}/route`} className="font-semibold underline">
              วาดเส้นทาง
            </Link>
          </p>
        ) : null}
      </section>

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          [n(E.runners), "นักวิ่งทั้งหมด"],
          [`${E.longestKm} กม.`, "เส้นทางยาวสุด"],
          [n(E.ambulances), "รถพยาบาล"],
          [n(E.medicBikes), "จักรยานแพทย์"],
          [n(E.toilets), "ห้องน้ำจุดปล่อยตัว"],
          [n(E.photographers), "ช่างภาพ"],
          [`${T.waterPoints} / ${E.waterPointsSuggested}`, "จุดน้ำ มี / แนะนำ"],
          [n(E.medicalPointsSuggested), "จุดแพทย์แนะนำ"],
        ].map(([v, l]) => (
          <div key={l} className="rounded-[var(--radius-card)] border border-bone-2 bg-surface px-3 py-2">
            <div className="font-display text-xl font-bold tabular-nums">{v}</div>
            <div className="text-xs text-smoke">{l}</div>
          </div>
        ))}
      </section>
      {plan.missingWaterKm.length ? (
        <p className="rounded-xl bg-bib/30 px-3 py-2 text-sm">
          ระยะห่างจุดน้ำ {plan.params.water_interval_km} กม. ยังขาดจุดน้ำแถว กม. {plan.missingWaterKm.join(", ")}{" "}
          <Link href={`/ops/${eventId}/stations`} className="font-semibold underline">
            เพิ่มจุด
          </Link>
        </p>
      ) : null}

      <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">ของใช้ต่อจุด</h2>
          <div className="flex flex-wrap gap-2">
            {canEdit ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const r = await call<{ updated: number }>("POST", `${base}/plan/apply-need`);
                      say("ok", r.updated ? `ตั้งจำนวนคนที่ต้องการแล้ว ${r.updated} จุด` : "จำนวนคนตรงกับสูตรอยู่แล้ว");
                      setPlan(await call<Plan>("GET", `${base}/plan`));
                    })
                  }
                  className="h-9 rounded-full border border-bone-2 px-3 text-sm font-semibold"
                >
                  ตั้งจำนวนคนตามสูตร
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const r = await call<{ created: number }>("POST", `${base}/deliveries/generate`);
                      say("ok", `สร้างใบส่งของแล้ว ${r.created} รายการ รายการที่ส่งถึงแล้วไม่ถูกแก้`);
                    })
                  }
                  className="h-9 rounded-full bg-navy px-3 text-sm font-semibold text-[#f3f2ec]"
                >
                  สร้างใบส่งของ
                </button>
              </>
            ) : null}
            {!pages || pages.includes("supply") ? (
              <Link href={`/ops/${eventId}/supply`} className="inline-flex h-9 items-center rounded-full border border-bone-2 px-3 text-sm font-semibold">
                ส่งของ
              </Link>
            ) : null}
            <Link href={`/ops/${eventId}/packlist`} className="inline-flex h-9 items-center rounded-full border border-bone-2 px-3 text-sm font-semibold">
              ใบจัดของ
            </Link>
            {!pages ? (
              <Link href={`/ops/${eventId}/print`} className="inline-flex h-9 items-center rounded-full border border-bone-2 px-3 text-sm font-semibold">
                พิมพ์ผัง A3
              </Link>
            ) : null}
          </div>
        </div>
        {msg ? (
          <p role={msg.kind === "err" ? "alert" : "status"} className={`mt-2 text-sm ${msg.kind === "err" ? "text-danger" : "text-track"}`}>
            {msg.text}
          </p>
        ) : null}
        {rows.length ? (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm tabular-nums">
              <thead>
                <tr className="border-b border-bone-2 text-left text-xs text-smoke">
                  <th className="py-2 pr-2 font-medium">จุด</th>
                  <th className="px-1 text-right font-medium">กม.</th>
                  <th className="px-1 text-right font-medium">นักวิ่งผ่าน</th>
                  <th className="px-1 text-right font-medium">แก้ว</th>
                  <th className="px-1 text-right font-medium">น้ำ (ล.)</th>
                  <th className="px-1 text-right font-medium">เกลือแร่ (ล.)</th>
                  <th className="px-1 text-right font-medium">น้ำขวด</th>
                  <th className="px-1 text-right font-medium">น้ำแข็ง (กก.)</th>
                  <th className="px-1 text-right font-medium">โต๊ะ</th>
                  <th className="px-1 text-right font-medium">เต็นท์</th>
                  <th className="px-1 text-right font-medium">ถังขยะ</th>
                  <th className="pl-1 text-right font-medium">คน (สูตร/ตั้งไว้)</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const k = STATION_KINDS[(r.kind as StationKind) in STATION_KINDS ? (r.kind as StationKind) : "other"];
                  return (
                    <tr key={r.id} className="border-b border-bone-2/60">
                      <td className="py-2 pr-2">
                        <span aria-hidden="true">{k.icon}</span> <span className="font-semibold">{r.code}</span> {r.name}
                        {r.through.some((t) => t.passes > 1) ? <span className="ml-1 text-xs text-smoke">(ผ่าน {Math.max(...r.through.map((t) => t.passes))} รอบ)</span> : null}
                      </td>
                      <td className="px-1 text-right">{r.kmMark ?? "–"}</td>
                      <td className="px-1 text-right">{n(r.runnersThrough)}</td>
                      <td className="px-1 text-right">{n(r.cups)}</td>
                      <td className="px-1 text-right">{n(r.water_l)}</td>
                      <td className="px-1 text-right">{r.cupsElec ? n(r.elec_l) : "–"}</td>
                      <td className="px-1 text-right">{n(r.bottles)}</td>
                      <td className="px-1 text-right">{n(r.ice_kg)}</td>
                      <td className="px-1 text-right">{n(r.tables)}</td>
                      <td className="px-1 text-right">{n(r.tents)}</td>
                      <td className="px-1 text-right">{n(r.bins)}</td>
                      <td className={`pl-1 text-right ${r.vol && r.vol > r.needCount ? "font-semibold text-danger" : ""}`}>
                        {n(r.vol)} / {n(r.needCount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="font-semibold">
                  <td className="py-2 pr-2">รวมจุดน้ำ</td>
                  <td />
                  <td />
                  <td className="px-1 text-right">{n(T.cups)}</td>
                  <td className="px-1 text-right">{n(T.water_l)}</td>
                  <td className="px-1 text-right">{n(T.elec_l)}</td>
                  <td className="px-1 text-right">{n(T.bottles)}</td>
                  <td className="px-1 text-right">{n(T.ice_kg)}</td>
                  <td className="px-1 text-right">{n(T.tables)}</td>
                  <td className="px-1 text-right">{n(T.tents)}</td>
                  <td className="px-1 text-right">{n(T.bins)}</td>
                  <td className="pl-1 text-right">{n(T.vol)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <p className="mt-3 text-sm text-smoke">
            ยังไม่มีจุดน้ำหรือจุดแพทย์{" "}
            <Link href={`/ops/${eventId}/stations`} className="font-semibold underline">
              ปักจุดประจำการ
            </Link>
          </p>
        )}
      </section>

      <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
        <button type="button" onClick={() => setShowParams((x) => !x)} aria-expanded={showParams} className="flex w-full items-center justify-between text-left">
          <h2 className="text-lg font-bold">สูตรที่ใช้</h2>
          <span className="text-sm text-smoke">{showParams ? "ซ่อน" : `ดู${canEdit ? "และแก้" : ""}`}</span>
        </button>
        {showParams ? (
          <form
            className="mt-3 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const params: Record<string, number | null> = {};
              for (const [k, v] of Object.entries(draft)) params[k] = v.trim() === "" ? null : Number(v);
              run(async () => {
                setPlan(await call<Plan>("PUT", `${base}/plan`, { params }));
                setDraft({});
                say("ok", "บันทึกสูตรแล้ว");
              });
            }}
          >
            {groups.map(([g, list]) => (
              <fieldset key={g}>
                <legend className="text-sm font-semibold">{g}</legend>
                <div className="mt-1 grid gap-2 sm:grid-cols-2">
                  {list.map(([k, d]) => {
                    const changed = k in plan.saved;
                    return (
                      <label key={k} className="flex items-center gap-2 text-sm">
                        <input
                          type="number"
                          step="any"
                          min={0}
                          disabled={!canEdit}
                          value={draft[k] ?? String(plan.params[k])}
                          onChange={(e) => setDraft((x) => ({ ...x, [k]: e.target.value }))}
                          className={`h-9 w-24 rounded-lg border px-2 text-right tabular-nums ${changed ? "border-track bg-lime/20" : "border-bone-2 bg-surface"}`}
                        />
                        <span className="min-w-0 flex-1">
                          {d[1]}
                          {changed ? <span className="text-xs text-smoke"> (ตั้งต้น {d[0]})</span> : null}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}
            {canEdit ? (
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={busy || !Object.keys(draft).length} className="h-10 rounded-full bg-navy px-5 text-sm font-semibold text-[#f3f2ec] disabled:opacity-40">
                  บันทึกสูตร
                </button>
                <button
                  type="button"
                  disabled={busy || !Object.keys(plan.saved).length}
                  onClick={() => {
                    if (!confirm("กลับไปใช้ค่าตั้งต้นทั้งหมด?")) return;
                    run(async () => {
                      setPlan(await call<Plan>("PUT", `${base}/plan`, { reset: true }));
                      setDraft({});
                      say("ok", "กลับไปใช้ค่าตั้งต้นแล้ว");
                    });
                  }}
                  className="h-10 rounded-full border border-bone-2 px-4 text-sm font-semibold disabled:opacity-40"
                >
                  ใช้ค่าตั้งต้น
                </button>
              </div>
            ) : null}
          </form>
        ) : null}
      </section>
    </div>
  );
}
