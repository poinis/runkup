"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { STATION_KINDS, type StationKind } from "@/lib/ops-stations";

type Delivery = { id: number; stationId: number; item: string; name: string; unit: string; qtyPlan: number; qtySent: number | null; source: string; deliveredAt: string | null; deliveredBy: string | null; note: string | null };
type Station = { id: number; code: string | null; name: string; kind: string; kmMark: number | null; lng: number; lat: number; note: string | null };
type Data = { items: Record<string, readonly [string, string]>; stations: Station[]; deliveries: Delivery[]; summary: { total: number; done: number; stations: number; stationsDone: number } };

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const j = (await res.json().catch(() => null)) as { data?: T; error?: { message: string } } | null;
  if (!res.ok || !j?.data) throw new Error(j?.error?.message ?? "ไม่สำเร็จ");
  return j.data;
}
const fmt = (v: number) => v.toLocaleString("th-TH");
const time = (s: string) => new Date(s).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });
const BY_KEY = "rk-supply-by";

// หน้าส่งของ (มือถือ): แต่ละจุดเป็นการ์ด ติ๊กทีละรายการ หรือ "ส่งครบทั้งจุด" · ผู้จัด/ผู้ควบคุมใช้ได้
export function SupplyBoard({ eventId, canEdit, initial, allStations }: { eventId: number; canEdit: boolean; initial: Data; allStations: { id: number; code: string | null; name: string }[] }) {
  const base = `/api/v1/ops/events/${eventId}`;
  const [data, setData] = useState(initial);
  const [by, setBy] = useState("");
  const [hideDone, setHideDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    try {
      setBy(localStorage.getItem(BY_KEY) ?? "");
    } catch {}
  }, []);
  const saveBy = (v: string) => {
    setBy(v);
    try {
      localStorage.setItem(BY_KEY, v);
    } catch {}
  };
  const refresh = async () => setData(await call<Data>("GET", `${base}/deliveries`));
  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh().catch(() => {});
    }, 20_000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const replace = (d: Delivery) =>
    setData((x) => {
      const deliveries = x.deliveries.map((o) => (o.id === d.id ? { ...o, ...d } : o));
      const st = x.stations.filter((s) => deliveries.some((o) => o.stationId === s.id));
      return { ...x, deliveries, summary: { total: deliveries.length, done: deliveries.filter((o) => o.deliveredAt).length, stations: st.length, stationsDone: st.filter((s) => deliveries.filter((o) => o.stationId === s.id).every((o) => o.deliveredAt)).length } };
    });
  async function mark(ids: number[], delivered: boolean) {
    setErr(null);
    try {
      const out = await Promise.all(ids.map((id) => call<{ delivery: Delivery }>("PATCH", `${base}/deliveries/${id}`, { delivered, by: by || null })));
      out.forEach((o) => replace(o.delivery));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "ไม่สำเร็จ");
    }
  }
  async function setSent(d: Delivery) {
    const v = prompt(`จำนวนที่ส่งจริง (${d.name}, แผน ${fmt(d.qtyPlan)} ${d.unit}) เว้นว่าง = ตามแผน`, d.qtySent != null ? String(d.qtySent) : "");
    if (v === null) return;
    const num = v.trim() === "" ? null : Number(v);
    if (num != null && !(num >= 0)) return;
    try {
      replace((await call<{ delivery: Delivery }>("PATCH", `${base}/deliveries/${d.id}`, { qtySent: num })).delivery);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "ไม่สำเร็จ");
    }
  }

  const groups = useMemo(
    () =>
      data.stations
        .map((s) => ({ s, ds: data.deliveries.filter((d) => d.stationId === s.id) }))
        .filter((g) => g.ds.length && (!hideDone || g.ds.some((d) => !d.deliveredAt))),
    [data, hideDone],
  );
  const S = data.summary;

  if (!S.total)
    return (
      <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-5">
        <h2 className="text-lg font-bold">ยังไม่มีใบส่งของ</h2>
        <p className="mt-1 text-sm text-ink-2">ผู้จัดกด &quot;สร้างใบส่งของ&quot; ในหน้าคำนวณ ระบบจะใส่น้ำ น้ำแข็ง แก้ว โต๊ะ เต็นท์ และถังขยะให้แต่ละจุดตามสูตร</p>
        <Link href={`/ops/${eventId}/plan`} className="mt-3 inline-flex h-10 items-center rounded-full bg-navy px-4 text-sm font-semibold text-[#f3f2ec]">
          ไปหน้าคำนวณ
        </Link>
      </section>
    );

  return (
    <div className="space-y-3">
      <section className="sticky top-14 z-[5] rounded-[var(--radius-card)] border border-bone-2 bg-surface/95 p-3 backdrop-blur">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="font-display text-2xl font-bold tabular-nums">
              {S.stationsDone}/{S.stations} <span className="text-sm font-medium text-smoke">จุดครบ</span>
            </div>
            <div className="text-xs text-smoke">
              ส่งถึงแล้ว {S.done} จาก {S.total} รายการ
            </div>
          </div>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuemin={0} aria-valuemax={S.total} aria-valuenow={S.done} aria-label="ความคืบหน้าส่งของ">
            <div className="h-full bg-track" style={{ width: `${(S.done / S.total) * 100}%` }} />
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
            <span className="shrink-0">ผู้ส่ง</span>
            <input value={by} onChange={(e) => saveBy(e.target.value)} placeholder="ชื่อ/ทะเบียนรถ" maxLength={60} className="h-9 min-w-0 flex-1 rounded-lg border border-bone-2 bg-surface px-2" />
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} className="h-4 w-4 accent-track" />
            ซ่อนจุดที่ครบ
          </label>
        </div>
        {err ? (
          <p role="alert" className="mt-1 text-sm text-danger">
            {err}
          </p>
        ) : null}
      </section>

      {groups.map(({ s, ds }) => {
        const k = STATION_KINDS[(s.kind as StationKind) in STATION_KINDS ? (s.kind as StationKind) : "other"];
        const left = ds.filter((d) => !d.deliveredAt);
        return (
          <section key={s.id} className={`rounded-[var(--radius-card)] border bg-surface p-3 ${left.length ? "border-bone-2" : "border-track"}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-semibold">
                  <span aria-hidden="true">{k.icon}</span> {s.code ? `${s.code} · ` : ""}
                  {s.name}
                </h3>
                <p className="text-xs text-smoke">
                  {s.kmMark != null ? `กม. ${s.kmMark} · ` : ""}
                  <a href={`https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`} target="_blank" rel="noreferrer" className="underline">
                    นำทาง
                  </a>
                  {s.note ? ` · ${s.note}` : ""}
                </p>
              </div>
              {left.length ? (
                <button type="button" onClick={() => mark(left.map((d) => d.id), true)} className="h-9 shrink-0 rounded-full bg-track px-3 text-sm font-semibold text-primary-fg">
                  ส่งครบทั้งจุด
                </button>
              ) : (
                <span className="shrink-0 rounded-full bg-lime/40 px-3 py-1 text-sm font-semibold">ครบแล้ว ✓</span>
              )}
            </div>
            <ul className="mt-2 divide-y divide-bone-2/60">
              {ds.map((d) => (
                <li key={d.id} className="flex items-center gap-3 py-2">
                  <input
                    type="checkbox"
                    checked={Boolean(d.deliveredAt)}
                    onChange={(e) => mark([d.id], e.target.checked)}
                    aria-label={`${d.name} ส่งถึงแล้ว`}
                    className="h-6 w-6 shrink-0 accent-track"
                  />
                  <span className="min-w-0 flex-1">
                    <span className={d.deliveredAt ? "text-smoke line-through" : ""}>{d.name}</span>
                    {d.source === "manual" ? <span className="ml-1 text-xs text-smoke">(เพิ่มเอง)</span> : null}
                    {d.deliveredAt ? (
                      <span className="block text-xs text-smoke">
                        {time(d.deliveredAt)}
                        {d.deliveredBy ? ` · ${d.deliveredBy}` : ""}
                      </span>
                    ) : null}
                  </span>
                  <button type="button" onClick={() => setSent(d)} className="shrink-0 text-right tabular-nums" aria-label={`แก้จำนวนที่ส่งจริงของ${d.name}`}>
                    <span className="font-semibold">{fmt(d.qtySent ?? d.qtyPlan)}</span> <span className="text-xs text-smoke">{d.unit}</span>
                    {d.qtySent != null && d.qtySent !== d.qtyPlan ? <span className="block text-xs text-smoke">แผน {fmt(d.qtyPlan)}</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {!groups.length ? <p className="text-center text-sm text-smoke">ส่งครบทุกจุดแล้ว</p> : null}

      {canEdit ? (
        <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-3">
          {adding ? (
            <form
              className="grid gap-2 sm:grid-cols-[1fr_1fr_100px_auto]"
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                try {
                  await call("POST", `${base}/deliveries`, { stationId: Number(f.get("stationId")), item: String(f.get("item")), qty: Number(f.get("qty")) });
                  await refresh();
                  setAdding(false);
                } catch (er) {
                  setErr(er instanceof Error ? er.message : "ไม่สำเร็จ");
                }
              }}
            >
              <select name="stationId" required aria-label="จุด" className="h-10 rounded-lg border border-bone-2 bg-surface px-2">
                {allStations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code ? `${s.code} · ` : ""}
                    {s.name}
                  </option>
                ))}
              </select>
              <input name="item" required maxLength={40} placeholder="ของ เช่น เปลสนาม" aria-label="ของ" className="h-10 rounded-lg border border-bone-2 bg-surface px-2" />
              <input name="qty" type="number" min={0.01} step="any" required placeholder="จำนวน" aria-label="จำนวน" className="h-10 rounded-lg border border-bone-2 bg-surface px-2" />
              <button type="submit" className="h-10 rounded-full bg-navy px-4 text-sm font-semibold text-[#f3f2ec]">
                เพิ่ม
              </button>
            </form>
          ) : (
            <button type="button" onClick={() => setAdding(true)} className="h-9 rounded-full border border-bone-2 px-3 text-sm font-semibold">
              + เพิ่มของเอง
            </button>
          )}
        </section>
      ) : null}
    </div>
  );
}
