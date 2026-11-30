"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import { type Map as MlMap, type Marker } from "maplibre-gl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createOpsMap, drawRoutes, fitToCoords } from "@/components/ops/ops-map";
import { DISTANCE_COLORS, type LngLat } from "@/lib/ops-geo";
import { STATION_KINDS, type StationKind } from "@/lib/ops-stations";

type Person = {
  crewId: number;
  name: string;
  rank: string | null;
  phone: string | null;
  role: string;
  team: string;
  bound: boolean;
  state: "none" | "ok" | "outside" | "out";
  checkin: { id: number; at: string; result: string; distanceM: number | null; confirmedAt: string | null; photoUrl: string | null; checkoutAt: string | null; checkoutResult: string | null; checkoutNote: string | null } | null;
};
type Station = { id: number; code: string | null; name: string; kind: string; team: string; lng: number; lat: number; kmMark: number | null; needCount: number; shiftStart: string | null; shiftEnd: string | null; sector: string | null; note: string | null; state: "empty" | "waiting" | "partial" | "ready" | "closed"; people: Person[] };
type Status = {
  event: { id: number; title: string; startsAt: string; status: string; schedule: string | null; window: { date: string; open: string; close: string; isOpen: boolean; anytime: boolean } };
  teams: { key: string; name: string; color: string }[];
  stations: Station[];
  unassigned: Person[];
  totals: { stations: number; ready: number; people: number; here: number; pending: number; out: number; incidents: number };
};
type Incident = { id: number; kind: string; kindLabel: string; note: string | null; status: "new" | "accepted" | "closed"; createdAt: string; lat: number | null; lng: number | null; photoUrl: string | null; station: { id: number; code: string | null; name: string } | null; reporter: { name: string; phone: string | null } | null };

const STATE_COLOR: Record<Station["state"], string> = { empty: "#94a3b8", waiting: "#dc2626", partial: "#f59e0b", ready: "#16a34a", closed: "#334155" };
const STATE_LABEL: Record<Station["state"], string> = { empty: "ไม่มีคน", waiting: "ยังไม่มีใครมา", partial: "มาบางส่วน", ready: "พร้อม", closed: "เลิกแล้ว" };
const P_LABEL: Record<Person["state"], string> = { none: "ยังไม่มา", ok: "มาแล้ว", outside: "รอยืนยัน", out: "เลิกงาน" };
const fmtT = (s: string | null) => (s ? new Date(s).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }) : "");

function beep() {
  try {
    const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    [0, 0.25, 0.5].forEach((t) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.value = 0.15;
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.15);
    });
  } catch {
    /* ไม่มีเสียง */
  }
}

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const j = (await res.json().catch(() => null)) as { data?: T; error?: { message: string } } | null;
  if (!res.ok || !j?.data) throw new Error(j?.error?.message ?? "ไม่สำเร็จ");
  return j.data;
}

export function ControlRoom({ eventId, routes, initial, initialIncidents, isOrganizer, readOnly = false }: { eventId: number; routes: LngLat[][]; initial: Status; initialIncidents: Incident[]; isOrganizer: boolean; readOnly?: boolean }) {
  const base = `/api/v1/ops/events/${eventId}`;
  const [st, setSt] = useState(initial);
  const [incidents, setIncidents] = useState(initialIncidents);
  const [sel, setSel] = useState<number | null>(null);
  const [tab, setTab] = useState<"list" | "map" | "incidents">("list");
  const [msg, setMsg] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState(() => new Date());
  const [settings, setSettings] = useState(false);
  const seen = useRef(new Set(initialIncidents.map((i) => i.id)));
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [s, inc] = await Promise.all([call<Status>("GET", `${base}/status`), call<{ incidents: Incident[] }>("GET", `${base}/incidents`)]);
      setSt(s);
      const fresh = inc.incidents.filter((i) => !seen.current.has(i.id));
      if (fresh.length) {
        fresh.forEach((i) => seen.current.add(i.id));
        beep();
        setMsg(`🚨 เหตุใหม่: ${fresh[0].kindLabel}${fresh[0].station ? ` ที่ ${fresh[0].station.code ?? fresh[0].station.name}` : ""}`);
      }
      setIncidents(inc.incidents);
      setUpdatedAt(new Date());
    } catch {
      /* เน็ตหลุดชั่วคราว รอรอบหน้า */
    }
  }, [base]);
  useEffect(() => {
    const t = window.setInterval(refresh, 15_000);
    return () => window.clearInterval(t);
  }, [refresh]);

  async function act(body: object, ok: string) {
    try {
      await call("POST", `${base}/control`, body);
      setMsg(ok);
      await refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "ไม่สำเร็จ");
    }
  }
  async function incAct(id: number, action: "accept" | "close" | "reopen") {
    try {
      await call("POST", `${base}/incidents/${id}`, { action });
      await refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "ไม่สำเร็จ");
    }
  }

  // ---------- แผนที่ ----------
  useEffect(() => {
    if (!box.current) return;
    const all = [...routes.flat(), ...initial.stations.map((s) => [s.lng, s.lat] as LngLat)];
    const center: LngLat = all[0] ?? [100.5018, 13.7563];
    const { map, destroy } = createOpsMap(box.current, center, (m) => {
      drawRoutes(m, routes.map((coords, i) => ({ color: DISTANCE_COLORS[i % DISTANCE_COLORS.length], coords })), -1, false);
      if (all.length) fitToCoords(m, all);
      setReady(true);
    });
    mapRef.current = map;
    return () => {
      destroy();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (tab === "map") window.setTimeout(() => mapRef.current?.resize(), 50);
  }, [tab]);

  const openInc = incidents.filter((i) => i.status !== "closed");
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    markers.current.forEach((m) => m.remove());
    markers.current = [];
    for (const s of st.stations) {
      const el = document.createElement("button");
      el.type = "button";
      const on = s.id === sel;
      const here = s.people.filter((p) => p.state === "ok" || p.state === "outside").length;
      el.style.cssText = `display:flex;align-items:center;justify-content:center;min-width:${on ? 40 : 30}px;height:${on ? 40 : 30}px;padding:0 6px;border-radius:999px;border:${on ? 3 : 2}px solid #fff;background:${STATE_COLOR[s.state]};color:#fff;font:700 11px/1 Kanit,system-ui,sans-serif;box-shadow:0 1px 4px rgba(0,0,0,.45);cursor:pointer`;
      el.textContent = s.code ?? `${here}/${s.people.length}`;
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        setSel(s.id);
      });
      const mk = new maplibregl.Marker({ element: el }).setLngLat([s.lng, s.lat]).addTo(map);
      el.setAttribute("aria-label", `${s.code ?? ""} ${s.name} ${STATE_LABEL[s.state]} ${here}/${s.people.length}`);
      markers.current.push(mk);
    }
    for (const i of openInc) {
      if (i.lat == null || i.lng == null) continue;
      const el = document.createElement("div");
      el.style.cssText = "width:22px;height:22px;border-radius:50%;background:#dc2626;border:3px solid #fff;box-shadow:0 0 0 6px rgba(220,38,38,.35);animation:rk-pulse 1.2s infinite";
      el.title = i.kindLabel;
      markers.current.push(new maplibregl.Marker({ element: el }).setLngLat([i.lng, i.lat]).addTo(map));
    }
  }, [ready, st, sel, openInc]);

  const selected = st.stations.find((s) => s.id === sel) ?? null;
  const groups = useMemo(() => {
    const g = new Map<string, Station[]>();
    for (const s of st.stations) g.set(s.team, [...(g.get(s.team) ?? []), s]);
    return [...g.entries()].map(([key, list]) => ({ team: st.teams.find((t) => t.key === key) ?? { key, name: key, color: "#64748b" }, list }));
  }, [st]);
  const t = st.totals;

  const stationList = (
    <div className="space-y-3">
      {groups.map(({ team, list }) => (
        <section key={team.key}>
          <h3 className="mb-1 flex items-center gap-1.5 text-xs font-bold text-smoke">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: team.color }} aria-hidden="true" />
            {team.name}
          </h3>
          <ul className="divide-y divide-bone-2 rounded-xl border border-bone-2 bg-surface">
            {list.map((s) => {
              const here = s.people.filter((p) => p.state === "ok" || p.state === "outside").length;
              const pend = s.people.filter((p) => p.state === "outside").length;
              return (
                <li key={s.id}>
                  <button type="button" onClick={() => setSel(s.id)} aria-pressed={s.id === sel} className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm ${s.id === sel ? "bg-lime-soft" : ""}`}>
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: STATE_COLOR[s.state] }} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">
                      <b>{s.code ?? "—"}</b> {s.name}
                    </span>
                    {pend ? <span className="rounded bg-bib-soft px-1.5 text-[11px] font-bold text-bib-ink">รอ {pend}</span> : null}
                    <span className="shrink-0 tabular-nums text-xs font-semibold">
                      {here}/{s.people.length}
                    </span>
                    <span className="sr-only">{STATE_LABEL[s.state]}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {st.unassigned.length ? <p className="text-xs text-smoke">ยังไม่ลงจุด {st.unassigned.length} คน (จัดในหน้าทีมงาน)</p> : null}
    </div>
  );

  const incidentPanel = (
    <div className="space-y-2">
      {incidents.length === 0 ? <p className="text-sm text-smoke">ยังไม่มีการแจ้งเหตุ</p> : null}
      {incidents.map((i) => (
        <article key={i.id} className={`rounded-xl border-2 p-3 text-sm ${i.status === "new" ? "border-danger-strong bg-danger-soft" : i.status === "accepted" ? "border-bib/50 bg-bib-soft" : "border-bone-2 bg-surface opacity-70"}`}>
          <div className="flex items-baseline justify-between gap-2">
            <b>🚨 {i.kindLabel}</b>
            <span className="text-xs text-smoke">{fmtT(i.createdAt)}</span>
          </div>
          <div className="text-xs">
            {i.station ? `${i.station.code ?? ""} ${i.station.name}` : "ไม่ระบุจุด"}
            {i.reporter ? ` · ${i.reporter.name}${i.reporter.phone ? ` ${i.reporter.phone}` : ""}` : ""}
          </div>
          {i.note ? <p className="mt-1">{i.note}</p> : null}
          {i.photoUrl ? (
            <a href={i.photoUrl} target="_blank" rel="noreferrer" className="text-xs text-sky-ink underline">
              ดูรูป
            </a>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {readOnly ? null : i.status === "new" ? <SmallBtn onClick={() => incAct(i.id, "accept")}>รับเรื่อง</SmallBtn> : null}
            {readOnly ? null : i.status !== "closed" ? <SmallBtn onClick={() => incAct(i.id, "close")}>ปิดเรื่อง</SmallBtn> : <SmallBtn onClick={() => incAct(i.id, "reopen")}>เปิดใหม่</SmallBtn>}
            {i.lat != null ? (
              <a href={`https://www.google.com/maps?q=${i.lat},${i.lng}`} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center rounded-full border border-bone-2 bg-surface px-3 text-xs font-semibold">
                นำทาง
              </a>
            ) : null}
          </div>
        </article>
      ))}
    </div>
  );

  return (
    <div className="space-y-3">
      <style>{`@keyframes rk-pulse{0%,100%{box-shadow:0 0 0 4px rgba(220,38,38,.45)}50%{box-shadow:0 0 0 12px rgba(220,38,38,0)}}@media (prefers-reduced-motion: reduce){*{animation:none!important}}`}</style>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Num label="จุดพร้อม" value={`${t.ready}/${t.stations}`} tone={t.ready === t.stations && t.stations ? "ok" : undefined} />
        <Num label="คนมาแล้ว" value={`${t.here + t.pending}/${t.people}`} />
        <Num label="รอยืนยัน" value={String(t.pending)} tone={t.pending ? "warn" : undefined} />
        <Num label="เหตุที่ยังเปิด" value={String(t.incidents)} tone={t.incidents ? "bad" : undefined} />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-smoke">
        <span>
          อัปเดต {fmtT(updatedAt.toISOString())} · รีเฟรชทุก 15 วิ
          {st.event.window.anytime ? " · โหมดซ้อม (งานเป็นร่าง)" : ` · เช็กอินได้ ${st.event.window.open}–${st.event.window.close} น.`}
        </span>
        <button type="button" onClick={refresh} className="rounded-full border border-bone-2 px-2.5 py-1 font-semibold text-ink">
          รีเฟรช
        </button>
        {isOrganizer ? (
          <button type="button" aria-expanded={settings} onClick={() => setSettings((x) => !x)} className="rounded-full border border-bone-2 px-2.5 py-1 font-semibold text-ink">
            ตั้งเวลา / กำหนดการ
          </button>
        ) : null}
        <button type="button" onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})} className="rounded-full border border-bone-2 px-2.5 py-1 font-semibold text-ink">
          เต็มจอ
        </button>
      </div>
      {msg ? (
        <p role="status" className="flex items-center justify-between rounded-lg bg-navy px-3 py-2 text-sm text-[#f3f2ec]">
          {msg}
          <button type="button" onClick={() => setMsg(null)} aria-label="ปิดข้อความ" className="px-2">
            ✕
          </button>
        </p>
      ) : null}
      {settings && isOrganizer ? <SettingsPanel base={base} st={st} onSaved={refresh} /> : null}

      <div className="flex gap-1 lg:hidden" role="tablist">
        {(
          [
            ["list", "รายการจุด"],
            ["map", "แผนที่"],
            ["incidents", `เหตุ${openInc.length ? ` (${openInc.length})` : ""}`],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`flex-1 rounded-full py-2 text-sm font-semibold ${tab === k ? "bg-navy text-[#f3f2ec]" : "bg-surface-2"}`}>
            {l}
          </button>
        ))}
      </div>

      <div className="grid gap-3 lg:grid-cols-[260px_minmax(0,1fr)_300px]">
        <div className={`${tab === "list" ? "" : "hidden"} lg:block lg:max-h-[calc(100dvh-16rem)] lg:overflow-y-auto`}>{stationList}</div>
        <div className={`${tab === "map" ? "" : "hidden"} relative h-[60dvh] overflow-hidden rounded-[var(--radius-card)] border border-bone-2 lg:block lg:h-[calc(100dvh-16rem)]`}>
          <div ref={box} className="h-full w-full" />
        </div>
        <div className={`${tab === "incidents" ? "" : "hidden"} lg:block lg:max-h-[calc(100dvh-16rem)] lg:overflow-y-auto`}>
          <h2 className="mb-2 font-bold">เหตุการณ์</h2>
          {incidentPanel}
        </div>
      </div>

      {st.event.schedule ? <Timeline schedule={st.event.schedule} date={st.event.window.date} /> : null}

      {selected ? <StationSheet s={selected} onClose={() => setSel(null)} onAct={readOnly ? null : act} /> : null}
    </div>
  );
}

function Num({ label, value, tone }: { label: string; value: string; tone?: "ok" | "warn" | "bad" }) {
  const c = tone === "ok" ? "bg-lime-soft text-lime-ink" : tone === "warn" ? "bg-bib-soft text-bib-ink" : tone === "bad" ? "bg-danger-soft text-danger" : "bg-surface";
  return (
    <div className={`rounded-xl border border-bone-2 px-3 py-2 ${c}`}>
      <div className="text-xs">{label}</div>
      <div className="font-display text-2xl font-bold tabular-nums">{value}</div>
    </div>
  );
}

function SmallBtn({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex h-8 items-center rounded-full border border-bone-2 bg-surface px-3 text-xs font-semibold">
      {children}
    </button>
  );
}

function StationSheet({ s, onClose, onAct }: { s: Station; onClose: () => void; onAct: ((b: object, ok: string) => Promise<void>) | null }) {
  const k = STATION_KINDS[(s.kind as StationKind) in STATION_KINDS ? (s.kind as StationKind) : "other"];
  return (
    <div role="dialog" aria-label={`จุด ${s.code ?? s.name}`} className="fixed inset-x-0 bottom-0 z-40 max-h-[75dvh] overflow-y-auto rounded-t-3xl border-t border-bone-2 bg-bone p-4 shadow-2xl lg:inset-x-auto lg:right-4 lg:bottom-4 lg:w-[420px] lg:rounded-3xl lg:border">
      <div className="mb-2 flex items-start gap-2">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg text-white" style={{ background: k.color }} aria-hidden="true">
          {k.icon}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-bold">
            {s.code ? `${s.code} · ` : ""}
            {s.name}
          </h2>
          <p className="text-xs text-smoke">
            <span className="font-semibold" style={{ color: STATE_COLOR[s.state] }}>
              {STATE_LABEL[s.state]}
            </span>
            {s.kmMark != null ? ` · กม. ${s.kmMark}` : ""}
            {s.shiftStart ? ` · ${s.shiftStart}–${s.shiftEnd ?? ""}` : ""} · ต้องการ {s.needCount}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="ปิด" className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-surface-2">
          ✕
        </button>
      </div>
      {s.note ? <p className="mb-2 text-sm text-ink-2">{s.note}</p> : null}
      <ul className="space-y-2">
        {s.people.length === 0 ? <li className="text-sm text-smoke">ยังไม่มีคนลงจุดนี้</li> : null}
        {s.people.map((p) => (
          <li key={p.crewId} className="rounded-xl border border-bone-2 bg-surface p-2.5">
            <div className="flex items-start gap-2">
              {p.checkin?.photoUrl ? (
                <a href={p.checkin.photoUrl} target="_blank" rel="noreferrer" className="shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.checkin.photoUrl} alt={`รูปเช็กอินของ ${p.name}`} className="h-12 w-12 rounded-lg object-cover" />
                </a>
              ) : null}
              <div className="min-w-0 flex-1 text-sm">
                <div className="font-semibold">
                  {p.rank ? <span className="font-normal text-smoke">{p.rank} </span> : null}
                  {p.name}
                  {p.role === "lead" ? <span className="ml-1 text-xs text-bib-ink">หัวหน้าจุด</span> : null}
                </div>
                <div className="text-xs text-smoke">
                  <span className={p.state === "ok" ? "font-semibold text-lime-ink" : p.state === "outside" ? "font-semibold text-bib-ink" : ""}>{P_LABEL[p.state]}</span>
                  {p.checkin ? ` · ${fmtT(p.checkin.at)}${p.checkin.result === "manual" ? " (เช็กอินแทน)" : p.checkin.distanceM != null ? ` · ห่าง ${p.checkin.distanceM} ม.` : ""}` : ""}
                  {p.checkin?.checkoutAt ? ` · ออก ${fmtT(p.checkin.checkoutAt)}${p.checkin.checkoutNote ? ` (${p.checkin.checkoutNote})` : ""}` : ""}
                  {p.phone ? (
                    <>
                      {" · "}
                      <a href={`tel:${p.phone}`} className="text-sky-ink underline">
                        {p.phone}
                      </a>
                    </>
                  ) : null}
                </div>
              </div>
            </div>
            {onAct ? <div className="mt-2 flex flex-wrap gap-1.5">
              {p.state === "outside" && p.checkin ? <SmallBtn onClick={() => onAct({ action: "confirm", checkinId: p.checkin!.id }, `ยืนยัน ${p.name} แล้ว`)}>ยืนยันว่ามาแล้ว</SmallBtn> : null}
              {p.state === "none" || p.state === "out" ? <SmallBtn onClick={() => onAct({ action: "checkin", crewId: p.crewId }, `เช็กอินแทน ${p.name} แล้ว`)}>เช็กอินแทน</SmallBtn> : null}
              {p.state === "ok" || p.state === "outside" ? <SmallBtn onClick={() => onAct({ action: "checkout", crewId: p.crewId }, `เช็กเอาต์แทน ${p.name} แล้ว`)}>เช็กเอาต์แทน</SmallBtn> : null}
              {p.state === "out" ? <SmallBtn onClick={() => onAct({ action: "undo-checkout", crewId: p.crewId }, `ยกเลิกเช็กเอาต์ ${p.name} แล้ว`)}>ยกเลิกเช็กเอาต์</SmallBtn> : null}
              {p.bound ? <SmallBtn onClick={() => onAct({ action: "unbind", crewId: p.crewId }, `ปลดเครื่องของ ${p.name} แล้ว`)}>ปลดเครื่อง</SmallBtn> : null}
            </div> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Timeline({ schedule, date }: { schedule: string; date: string }) {
  const items = schedule
    .split("\n")
    .map((l) => l.trim().match(/^(\d{1,2}[:.]\d{2})\s+(.+)$/))
    .filter((m): m is RegExpMatchArray => Boolean(m))
    .map((m) => ({ hm: m[1].replace(".", ":").padStart(5, "0"), text: m[2] }));
  if (!items.length) return null;
  const nowLocal = new Date(Date.now() + 7 * 3600e3);
  const today = nowLocal.toISOString().slice(0, 10) === date;
  const nowHm = `${String(nowLocal.getUTCHours()).padStart(2, "0")}:${String(nowLocal.getUTCMinutes()).padStart(2, "0")}`;
  return (
    <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-3">
      <h2 className="mb-2 font-bold">กำหนดการวันงาน</h2>
      <ol className="flex gap-2 overflow-x-auto pb-1">
        {items.map((it, i) => {
          const past = today && it.hm <= nowHm;
          return (
            <li key={i} className={`shrink-0 rounded-xl border px-3 py-2 text-sm ${past ? "border-bone-2 bg-surface-2 text-smoke" : "border-navy/30"}`}>
              <div className="font-display font-bold tabular-nums">{it.hm}</div>
              <div className="max-w-[12rem] truncate">{it.text}</div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function SettingsPanel({ base, st, onSaved }: { base: string; st: Status; onSaved: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const v = (n: string) => String(f.get(n) ?? "").trim() || null;
    setBusy(true);
    setErr(null);
    try {
      await call("PUT", `${base}/settings`, { checkinOpen: v("open"), checkinClose: v("close"), schedule: v("schedule") });
      await onSaved();
    } catch (x) {
      setErr(x instanceof Error ? x.message : "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="grid gap-2 rounded-[var(--radius-card)] border border-bone-2 bg-surface p-3 text-sm sm:grid-cols-[auto_auto_minmax(0,1fr)_auto] sm:items-end">
      <label>
        <span className="text-xs text-smoke">เปิดเช็กอิน</span>
        <input name="open" type="time" defaultValue={st.event.window.open} className="h-9 w-full rounded-lg border border-bone-2 bg-surface px-2" />
      </label>
      <label>
        <span className="text-xs text-smoke">ปิดเช็กอิน</span>
        <input name="close" type="time" defaultValue={st.event.window.close} className="h-9 w-full rounded-lg border border-bone-2 bg-surface px-2" />
      </label>
      <label>
        <span className="text-xs text-smoke">กำหนดการ (บรรทัดละ “HH:MM รายการ”)</span>
        <textarea name="schedule" rows={3} defaultValue={st.event.schedule ?? ""} placeholder={"04:00 ทีมงานถึงจุด\n05:00 ปล่อยตัว 10K"} className="w-full rounded-lg border border-bone-2 bg-surface px-2 py-1.5" />
      </label>
      <button type="submit" disabled={busy} className="h-9 rounded-full bg-lime px-4 font-semibold text-navy disabled:opacity-50">
        {busy ? "กำลังบันทึก…" : "บันทึก"}
      </button>
      {err ? <p role="alert" className="text-danger sm:col-span-4">{err}</p> : null}
    </form>
  );
}
