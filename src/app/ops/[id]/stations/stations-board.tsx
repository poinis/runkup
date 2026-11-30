"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import { type Map as MlMap, type Marker } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import { createOpsMap, drawRoutes, fitToCoords } from "@/components/ops/ops-map";
import { DISTANCE_COLORS, type LngLat } from "@/lib/ops-geo";
import { DEFAULT_RADIUS_M, KIND_KEYS, STATION_KINDS, type StationKind } from "@/lib/ops-stations";

export type StationView = {
  id: number;
  kind: string;
  team: string;
  code: string | null;
  name: string;
  lng: number;
  lat: number;
  kmMark: number | null;
  distanceId: number | null;
  radiusM: number | null;
  shiftStart: string | null;
  shiftEnd: string | null;
  needCount: number;
  sector: string | null;
  note: string | null;
  openVolunteer: boolean;
};
type Dist = { id: number; label: string; coords: LngLat[] };

const kindOf = (k: string) => STATION_KINDS[(k as StationKind) in STATION_KINDS ? (k as StationKind) : "other"];
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const j = (await res.json().catch(() => null)) as { data?: T; error?: { message: string } } | null;
  if (!res.ok || !j?.data) throw new Error(j?.error?.message ?? "ไม่สำเร็จ");
  return j.data;
}

type Team = { key: string; name: string; color: string };

export function StationsBoard({ eventId, distances, initial, center, canEdit, teams }: { eventId: number; distances: Dist[]; initial: StationView[]; center: LngLat; canEdit: boolean; teams: Team[] }) {
  const teamName = (k: string) => teams.find((t) => t.key === k)?.name ?? k;
  const base = `/api/v1/ops/events/${eventId}/stations`;
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const markers = useRef(new Map<number, Marker>());
  const [ready, setReady] = useState(false);
  const [stations, setStations] = useState(initial);
  const [selected, setSelected] = useState<number | null>(null);
  const [placing, setPlacing] = useState(false);
  const [placeKind, setPlaceKind] = useState<StationKind>("water");
  const [team, setTeam] = useState("");
  const [active, setActive] = useState(Math.max(0, distances.findIndex((d) => d.coords.length > 1)));
  const [step, setStep] = useState("2");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const routes = useMemo(() => distances.map((d, i) => ({ color: DISTANCE_COLORS[i % DISTANCE_COLORS.length], coords: d.coords })), [distances]);
  const dist = distances[active];

  const say = (kind: "ok" | "err", text: string) => {
    setMsg({ kind, text });
    window.setTimeout(() => setMsg((m) => (m?.text === text ? null : m)), 3500);
  };
  const placingRef = useRef({ placing, placeKind, distId: dist?.id ?? null });
  placingRef.current = { placing, placeKind, distId: dist?.id ?? null };

  async function create(at: LngLat, kind: StationKind) {
    try {
      const r = await call<{ station: StationView }>("POST", base, { kind, lng: r6(at[0]), lat: r6(at[1]), distanceId: placingRef.current.distId });
      setStations((xs) => [...xs, r.station]);
      setSelected(r.station.id);
    } catch (e) {
      say("err", e instanceof Error ? e.message : "ปักจุดไม่สำเร็จ");
    }
  }
  async function update(id: number, patch: Partial<StationView>) {
    try {
      const r = await call<{ station: StationView }>("PATCH", `${base}/${id}`, patch);
      setStations((xs) => xs.map((s) => (s.id === id ? r.station : s)));
      return true;
    } catch (e) {
      say("err", e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");
      return false;
    }
  }
  async function remove(id: number) {
    const s = stations.find((x) => x.id === id);
    if (!s || !confirm(`ลบจุด ${s.code ? `${s.code} ` : ""}${s.name}?`)) return;
    try {
      await call("DELETE", `${base}/${id}`);
      setStations((xs) => xs.filter((x) => x.id !== id));
      setSelected(null);
      say("ok", "ลบจุดแล้ว");
    } catch (e) {
      say("err", e instanceof Error ? e.message : "ลบไม่สำเร็จ");
    }
  }
  async function water() {
    if (!dist || dist.coords.length < 2) return say("err", "วาดเส้นทางของระยะที่เลือกก่อน");
    setBusy(true);
    try {
      const r = await call<{ created: StationView[]; skipped: number }>("POST", `${base}/water`, { distanceId: dist.id, stepKm: Number(step) });
      setStations((xs) => [...xs, ...r.created]);
      say("ok", r.created.length ? `สร้างจุดน้ำ ${r.created.length} จุด${r.skipped ? ` (ข้าม ${r.skipped} จุดที่มีอยู่แล้ว)` : ""}` : "ไม่มีจุดใหม่ มีจุดน้ำตามระยะนี้อยู่แล้ว");
    } catch (e) {
      say("err", e instanceof Error ? e.message : "สร้างไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  // ---------- แผนที่ ----------
  useEffect(() => {
    if (!box.current) return;
    const { map, destroy } = createOpsMap(box.current, center, () => setReady(true));
    mapRef.current = map;
    map.on("click", (e) => {
      const p = placingRef.current;
      if (p.placing) void create([e.lngLat.lng, e.lngLat.lat], p.placeKind);
    });
    return () => {
      destroy();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    drawRoutes(map, routes, active);
    map.getCanvas().style.cursor = placing ? "crosshair" : "";
  }, [ready, routes, active, placing]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const all = [...routes.flatMap((r) => r.coords), ...initial.map((s) => [s.lng, s.lat] as LngLat)];
    if (all.length) fitToCoords(map, all);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // หมุดจุด (สร้างใหม่ทั้งหมดเมื่อรายการ/การเลือก/ตัวกรองเปลี่ยน — จำนวนจุดต่องานไม่เกินหลักร้อย)
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    markers.current.forEach((m) => m.remove());
    markers.current.clear();
    for (const s of stations) {
      if (team && s.team !== team) continue;
      const k = kindOf(s.kind);
      const el = document.createElement("button");
      el.type = "button";
      el.setAttribute("aria-label", `${s.code ? `${s.code} · ` : ""}${s.name}`);
      const sel = s.id === selected;
      el.style.cssText = "display:flex;flex-direction:column;align-items:center;background:none;border:0;padding:0;cursor:pointer";
      el.innerHTML = `<span style="display:flex;align-items:center;justify-content:center;width:${sel ? 34 : 28}px;height:${sel ? 34 : 28}px;border-radius:50%;background:${k.color};border:${sel ? 3 : 2}px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.45);font-size:${sel ? 16 : 13}px;color:#fff">${k.icon}</span><span style="margin-top:2px;padding:0 5px;border-radius:6px;background:${sel ? "#0a1130" : "rgba(255,255,255,.92)"};color:${sel ? "#fff" : "#0a1130"};font:700 11px/16px Kanit,system-ui,sans-serif;white-space:nowrap">${(s.code || s.name).replace(/[<>&]/g, "")}</span>`;
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        setSelected(s.id);
      });
      const mk = new maplibregl.Marker({ element: el, draggable: canEdit, anchor: "bottom" }).setLngLat([s.lng, s.lat]).addTo(map);
      el.setAttribute("aria-label", `${k.label} ${s.code ? `${s.code} · ` : ""}${s.name}`); // MapLibre ตั้งเป็น "Map marker" ทับ
      if (canEdit)
        mk.on("dragend", () => {
          const ll = mk.getLngLat();
          void update(s.id, { lng: r6(ll.lng), lat: r6(ll.lat), distanceId: s.distanceId ?? placingRef.current.distId });
        });
      markers.current.set(s.id, mk);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, stations, selected, team, canEdit]);

  const list = useMemo(() => stations.filter((s) => !team || s.team === team).sort((a, b) => (a.kmMark ?? 999) - (b.kmMark ?? 999) || a.id - b.id), [stations, team]);
  const need = stations.reduce((n, s) => n + s.needCount, 0);
  const sel = stations.find((s) => s.id === selected) ?? null;
  const fly = (s: StationView) => mapRef.current?.flyTo({ center: [s.lng, s.lat], zoom: Math.max(mapRef.current.getZoom(), 16), duration: 500 });

  return (
    <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_340px]">
      <div className="relative -mx-4 h-[55dvh] min-h-[340px] overflow-hidden md:mx-0 md:h-[calc(100dvh-12rem)] md:rounded-[var(--radius-card)] md:border md:border-bone-2">
        <div ref={box} className="h-full w-full" />
        <div className="absolute inset-x-2 top-2 z-10 space-y-2">
          {distances.length ? (
            <div className="flex gap-1.5 overflow-x-auto pb-0.5" role="tablist" aria-label="เส้นทางที่ใช้คำนวณกิโล">
              {distances.map((d, i) => (
                <button
                  key={d.id}
                  type="button"
                  role="tab"
                  aria-selected={i === active}
                  onClick={() => setActive(i)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold shadow ${i === active ? "bg-navy text-[#f3f2ec]" : "bg-surface text-ink"}`}
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: routes[i].color }} aria-hidden="true" />
                  {d.label}
                  {d.coords.length < 2 ? <span className="text-xs opacity-70">ไม่มีเส้น</span> : null}
                </button>
              ))}
            </div>
          ) : null}
          {placing ? <p className="inline-block rounded-lg bg-navy/85 px-2.5 py-1 text-xs text-white">แตะบนแผนที่เพื่อปัก{STATION_KINDS[placeKind].label}</p> : null}
          {msg ? (
            <p role={msg.kind === "err" ? "alert" : "status"} className={`inline-block rounded-lg px-2.5 py-1 text-xs font-semibold text-white ${msg.kind === "err" ? "bg-danger-strong" : "bg-[#16a34a]"}`}>
              {msg.text}
            </p>
          ) : null}
        </div>
      </div>

      <aside className="space-y-3 md:max-h-[calc(100dvh-12rem)] md:overflow-y-auto">
        {canEdit ? (
          <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-3">
            <div className="flex items-center gap-2">
              <select value={placeKind} onChange={(e) => setPlaceKind(e.target.value as StationKind)} aria-label="ประเภทจุดที่จะปัก" className="min-w-0 flex-1 rounded-xl border border-bone-2 bg-surface px-2 py-2 text-sm">
                {KIND_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {STATION_KINDS[k].icon} {STATION_KINDS[k].label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-pressed={placing}
                onClick={() => setPlacing((p) => !p)}
                className={`h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${placing ? "bg-bib text-navy" : "bg-navy text-[#f3f2ec]"}`}
              >
                {placing ? "เลิกปัก" : "ปักจุด"}
              </button>
            </div>
            <div className="mt-2 flex items-center gap-2 text-sm">
              <span>จุดน้ำทุก</span>
              <input value={step} onChange={(e) => setStep(e.target.value)} inputMode="decimal" aria-label="ระยะห่างจุดน้ำ (กม.)" className="w-14 rounded-lg border border-bone-2 bg-surface px-2 py-1.5 text-center tabular-nums" />
              <span>กม. ของ {dist?.label ?? "-"}</span>
              <button type="button" onClick={water} disabled={busy || !dist} className="ml-auto h-9 rounded-full border border-bone-2 px-3 text-xs font-semibold disabled:opacity-40">
                สร้าง
              </button>
            </div>
          </section>
        ) : null}

        <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface">
          <div className="flex items-baseline justify-between px-3 pt-3">
            <h2 className="font-bold">จุดประจำการ</h2>
            <span className="text-xs text-smoke tabular-nums">
              {stations.length} จุด · ต้องการ {need} คน
            </span>
          </div>
          <div className="flex gap-1 overflow-x-auto px-3 py-2" role="radiogroup" aria-label="กรองตามฝ่าย">
            {[{ key: "", name: "ทั้งหมด" }, ...teams].map((t) => (
              <button
                key={t.key}
                type="button"
                role="radio"
                aria-checked={team === t.key}
                onClick={() => setTeam(t.key)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${team === t.key ? "bg-navy text-[#f3f2ec]" : "bg-surface-2 text-ink"}`}
              >
                {t.name}
              </button>
            ))}
          </div>
          {list.length === 0 ? (
            <p className="px-3 pb-3 text-sm text-smoke">{stations.length ? "ไม่มีจุดในฝ่ายนี้" : canEdit ? "กด \"ปักจุด\" แล้วแตะบนแผนที่ หรือสร้างจุดน้ำอัตโนมัติ" : "ยังไม่มีจุด"}</p>
          ) : (
            <ul className="divide-y divide-bone-2 border-t border-bone-2">
              {list.map((s) => {
                const k = kindOf(s.kind);
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(s.id);
                        fly(s);
                      }}
                      className={`flex w-full items-center gap-2.5 px-3 py-2 text-left ${s.id === selected ? "bg-lime-soft" : ""}`}
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm text-white" style={{ background: k.color }} aria-hidden="true">
                        {k.icon}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">
                          {s.code ? `${s.code} · ` : ""}
                          {s.name}
                        </span>
                        <span className="block truncate text-xs text-smoke">
                          {teamName(s.team)}
                          {s.kmMark != null ? ` · กม. ${s.kmMark}` : ""}
                          {s.shiftStart ? ` · ${s.shiftStart}–${s.shiftEnd ?? ""}` : ""}
                        </span>
                      </span>
                      <span className="shrink-0 text-sm font-semibold tabular-nums" title="จำนวนคนที่ต้องการ">
                        {s.needCount}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {sel ? <StationForm key={sel.id} s={sel} teams={teams} canEdit={canEdit} onSave={(p) => update(sel.id, p)} onDelete={() => remove(sel.id)} onFly={() => fly(sel)} onClose={() => setSelected(null)} /> : null}
      </aside>
    </div>
  );
}

function StationForm({ s, teams, canEdit, onSave, onDelete, onFly, onClose }: { s: StationView; teams: Team[]; canEdit: boolean; onSave: (p: Partial<StationView>) => Promise<boolean>; onDelete: () => void; onFly: () => void; onClose: () => void }) {
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const k = kindOf(s.kind);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const s2 = (n: string) => String(f.get(n) ?? "").trim();
    const numOrNull = (n: string) => (s2(n) === "" ? null : Number(s2(n)));
    setSaving(true);
    const ok = await onSave({
      code: s2("code") || null,
      name: s2("name") || s.name,
      kind: s2("kind"),
      team: s2("team"),
      needCount: Number(s2("needCount") || 0),
      shiftStart: s2("shiftStart") || null,
      shiftEnd: s2("shiftEnd") || null,
      kmMark: numOrNull("kmMark"),
      radiusM: numOrNull("radiusM"),
      sector: s2("sector") || null,
      note: s2("note") || null,
      openVolunteer: f.get("openVolunteer") === "on",
    });
    setSaving(false);
    if (ok) {
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2000);
    }
  }
  const field = "w-full rounded-lg border border-bone-2 bg-surface px-2.5 py-1.5 text-sm disabled:bg-surface-2";
  return (
    <section className="rounded-[var(--radius-card)] border-2 bg-surface p-3" style={{ borderColor: k.color }} aria-label="รายละเอียดจุด">
      <div className="mb-2 flex items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate font-bold">
          {k.icon} {s.code ? `${s.code} · ` : ""}
          {s.name}
        </h3>
        <button type="button" onClick={onFly} className="rounded-full px-2 py-1 text-xs font-semibold text-sky-ink">
          ดูบนแผนที่
        </button>
        <button type="button" onClick={onClose} aria-label="ปิด" className="flex h-8 w-8 items-center justify-center rounded-full text-smoke hover:bg-surface-2">
          ✕
        </button>
      </div>
      <form onSubmit={submit} className="grid grid-cols-2 gap-2 text-sm">
        <label className="col-span-1">
          <span className="text-xs text-smoke">รหัส</span>
          <input name="code" defaultValue={s.code ?? ""} maxLength={10} disabled={!canEdit} className={field} />
        </label>
        <label className="col-span-1">
          <span className="text-xs text-smoke">คนที่ต้องการ</span>
          <input name="needCount" type="number" min={0} max={500} defaultValue={s.needCount} disabled={!canEdit} className={field} />
        </label>
        <label className="col-span-2">
          <span className="text-xs text-smoke">ชื่อจุด</span>
          <input name="name" defaultValue={s.name} maxLength={120} disabled={!canEdit} className={field} />
        </label>
        <label>
          <span className="text-xs text-smoke">ประเภท</span>
          <select name="kind" defaultValue={s.kind} disabled={!canEdit} className={field}>
            {KIND_KEYS.map((x) => (
              <option key={x} value={x}>
                {STATION_KINDS[x].label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="text-xs text-smoke">ฝ่าย</span>
          <select name="team" defaultValue={s.team} disabled={!canEdit} className={field}>
            {teams.map((t) => (
              <option key={t.key} value={t.key}>
                {t.name}
              </option>
            ))}
            {teams.some((t) => t.key === s.team) ? null : <option value={s.team}>{s.team}</option>}
          </select>
        </label>
        <label>
          <span className="text-xs text-smoke">เริ่มประจำ</span>
          <input name="shiftStart" type="time" defaultValue={s.shiftStart ?? ""} disabled={!canEdit} className={field} />
        </label>
        <label>
          <span className="text-xs text-smoke">ถึง</span>
          <input name="shiftEnd" type="time" defaultValue={s.shiftEnd ?? ""} disabled={!canEdit} className={field} />
        </label>
        <label>
          <span className="text-xs text-smoke">กม. บนเส้นทาง</span>
          <input name="kmMark" inputMode="decimal" defaultValue={s.kmMark ?? ""} disabled={!canEdit} className={field} />
        </label>
        <label>
          <span className="text-xs text-smoke">รัศมีเช็กอิน (ม.)</span>
          <input name="radiusM" type="number" min={10} max={5000} placeholder={String(DEFAULT_RADIUS_M)} defaultValue={s.radiusM ?? ""} disabled={!canEdit} className={field} />
        </label>
        <label className="col-span-2">
          <span className="text-xs text-smoke">โซน / เซกเตอร์</span>
          <input name="sector" defaultValue={s.sector ?? ""} maxLength={40} disabled={!canEdit} className={field} />
        </label>
        <label className="col-span-2">
          <span className="text-xs text-smoke">หน้าที่ / หมายเหตุ</span>
          <textarea name="note" defaultValue={s.note ?? ""} maxLength={500} rows={2} disabled={!canEdit} className={field} />
        </label>
        <label className="col-span-2 flex items-center gap-2">
          <input name="openVolunteer" type="checkbox" defaultChecked={s.openVolunteer} disabled={!canEdit} className="accent-track" />
          เปิดให้อาสาสมัครเลือกจุดนี้
        </label>
        {canEdit ? (
          <div className="col-span-2 mt-1 flex items-center gap-2">
            <button type="submit" disabled={saving} className="h-10 rounded-full bg-lime px-5 text-sm font-semibold text-navy disabled:opacity-50">
              {saving ? "กำลังบันทึก…" : saved ? "บันทึกแล้ว" : "บันทึก"}
            </button>
            <button type="button" onClick={onDelete} className="ml-auto py-1 text-sm text-danger underline">
              ลบจุด
            </button>
          </div>
        ) : null}
      </form>
    </section>
  );
}
