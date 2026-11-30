"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import "@/components/ops/ops-map"; // ตั้ง worker URL ของ maplibre v6
import { type Map as MlMap, type Marker } from "maplibre-gl";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { installRouteFx, routeMarks } from "@/components/ops/route-fx";
import { DISTANCE_COLORS, isLoop, lineKm, type LngLat } from "@/lib/ops-geo";

type Dist = { id: number; label: string; distanceM: number; route: { coordinates: LngLat[]; source: string } | null };
type State = { id: number; label: string; km: number; color: string; vertices: LngLat[]; locked: boolean; dirty: boolean; source: string | null };
type Mode = "draw" | "edit" | "view";

const STYLE = "https://tiles.openfreemap.org/styles/positron";
const MAX_EDIT = 400;
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

export function RouteEditor({ eventId, distances, eventRoute, center, canEdit }: { eventId: number; distances: Dist[]; eventRoute: LngLat[] | null; center: LngLat; canEdit: boolean }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [ready, setReady] = useState(false);
  const [dists, setDists] = useState<State[]>(() =>
    distances.map((d, i) => {
      const v = d.route?.coordinates ?? [];
      return { id: d.id, label: d.label, km: d.distanceM / 1000, color: DISTANCE_COLORS[i % DISTANCE_COLORS.length], vertices: v, locked: v.length > MAX_EDIT, dirty: false, source: d.route?.source ?? null };
    }),
  );
  const [active, setActive] = useState(0);
  const [mode, setMode] = useState<Mode>(canEdit && !distances[0]?.route ? "draw" : "view");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const cur = dists[active];
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const activeRef = useRef(active);
  activeRef.current = active;

  const patch = useCallback((i: number, f: (d: State) => Partial<State>) => setDists((xs) => xs.map((d, j) => (j === i ? { ...d, ...f(d) } : d))), []);

  // ---------- แผนที่ ----------
  useEffect(() => {
    if (!box.current) return;
    const map = new maplibregl.Map({ container: box.current, style: STYLE, center, zoom: 13, attributionControl: { compact: true } });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");
    map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");
    let stopFx = () => {};
    map.on("load", () => {
      map.addSource("routes", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "routes-casing", type: "line", source: "routes", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#fff", "line-width": ["case", ["get", "active"], 8, 5], "line-opacity": ["case", ["get", "active"], 1, 0.6] } });
      map.addLayer({ id: "routes-line", type: "line", source: "routes", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": ["case", ["get", "active"], 5, 3], "line-opacity": ["case", ["get", "active"], 1, 0.45] } });
      stopFx = installRouteFx(map, "routes");
      setReady(true);
    });
    map.on("click", (e) => {
      if (modeRef.current !== "draw") return;
      const i = activeRef.current;
      setDists((xs) =>
        xs.map((d, j) => (j === i && !d.locked ? { ...d, vertices: [...d.vertices, [r6(e.lngLat.lng), r6(e.lngLat.lat)] as LngLat], dirty: true } : d)),
      );
    });
    return () => {
      stopFx();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // วาดเส้นทุกระยะ (ระยะที่เลือกเด่น) + ป้ายกิโลของระยะที่เลือก
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const src = map.getSource("routes") as maplibregl.GeoJSONSource | undefined;
    src?.setData({
      type: "FeatureCollection",
      features: dists
        .map((d, i) => ({ d, i }))
        .filter(({ d }) => d.vertices.length > 1)
        .sort((a, b) => (a.i === active ? 1 : b.i === active ? -1 : 0))
        .map(({ d, i }) => ({ type: "Feature" as const, properties: { color: d.color, active: i === active }, geometry: { type: "LineString" as const, coordinates: d.vertices } })),
    });
    const marks = map.getSource("route-marks") as maplibregl.GeoJSONSource | undefined;
    marks?.setData({ type: "FeatureCollection", features: cur ? routeMarks(cur.vertices, cur.color) : [] });
    map.getCanvas().style.cursor = mode === "draw" ? "crosshair" : "";
  }, [dists, active, ready, mode, cur]);

  // จุดลากแก้ (โหมดแก้ไข)
  useEffect(() => {
    markers.current.forEach((m) => m.remove());
    markers.current = [];
    const map = mapRef.current;
    if (!ready || !map || mode !== "edit" || !cur || cur.locked) return;
    cur.vertices.forEach((v, i) => {
      const el = document.createElement("button");
      el.type = "button";
      const end = i === 0 || i === cur.vertices.length - 1;
      el.setAttribute("aria-label", i === 0 ? "จุดเริ่ม (แตะเพื่อลบ)" : i === cur.vertices.length - 1 ? "จุดสุดท้าย (แตะเพื่อลบ)" : `จุดที่ ${i + 1} (แตะเพื่อลบ)`);
      el.style.cssText = `width:${end ? 18 : 14}px;height:${end ? 18 : 14}px;border-radius:50%;background:${end ? cur.color : "#fff"};border:3px solid ${end ? "#fff" : cur.color};box-shadow:0 1px 3px rgba(0,0,0,.4);cursor:grab;padding:0`;
      const mk = new maplibregl.Marker({ element: el, draggable: true }).setLngLat(v).addTo(map);
      mk.on("dragend", () => {
        const p = mk.getLngLat();
        patch(active, (d) => ({ vertices: d.vertices.map((x, j) => (j === i ? ([r6(p.lng), r6(p.lat)] as LngLat) : x)), dirty: true }));
      });
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        patch(active, (d) => ({ vertices: d.vertices.filter((_, j) => j !== i), dirty: true }));
      });
      markers.current.push(mk);
    });
  }, [ready, mode, cur, active, patch]);

  // ซูมไปที่เส้นของระยะที่เลือกเมื่อสลับระยะ
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !cur || cur.vertices.length < 2) return;
    const b = new maplibregl.LngLatBounds(cur.vertices[0], cur.vertices[0]);
    cur.vertices.forEach((v) => b.extend(v));
    map.fitBounds(b, { padding: 60, maxZoom: 16, duration: 600 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, ready]);

  // ---------- คำสั่ง ----------
  const say = (kind: "ok" | "err", text: string) => {
    setMsg({ kind, text });
    window.setTimeout(() => setMsg((m) => (m?.text === text ? null : m)), 3500);
  };
  const undo = () => patch(active, (d) => ({ vertices: d.vertices.slice(0, -1), dirty: true }));
  const closeLoop = () => patch(active, (d) => (d.vertices.length > 2 && !isLoop(d.vertices) ? { vertices: [...d.vertices, d.vertices[0]], dirty: true } : {}));
  const outBack = () => patch(active, (d) => (d.vertices.length > 1 ? { vertices: [...d.vertices, ...d.vertices.slice(0, -1).reverse()], dirty: true } : {}));
  const clear = () => {
    if (cur.vertices.length && !confirm(`ล้างเส้นทาง ${cur.label}?`)) return;
    patch(active, () => ({ vertices: [], locked: false, dirty: true }));
    setMode("draw");
  };

  async function call(method: string, body?: BodyInit, json = true) {
    const res = await fetch(`/api/v1/ops/events/${eventId}/routes/${cur.id}`, { method, body, headers: json && body ? { "content-type": "application/json" } : undefined });
    const out = (await res.json().catch(() => null)) as { data?: { route: { coordinates: LngLat[]; source: string } | null }; error?: { message: string } } | null;
    if (!res.ok || !out?.data) throw new Error(out?.error?.message ?? "บันทึกไม่สำเร็จ");
    return out.data.route;
  }
  async function save() {
    setBusy(true);
    try {
      const route = cur.vertices.length < 2 ? await call("DELETE") : await call("PUT", JSON.stringify({ coordinates: cur.vertices }));
      patch(active, () => ({ dirty: false, source: route?.source ?? null }));
      say("ok", `บันทึกเส้นทาง ${cur.label} แล้ว`);
      router.refresh();
    } catch (e) {
      say("err", e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }
  async function importFile(f: File) {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", f);
      const route = await call("PUT", fd, false);
      if (route) patch(active, () => ({ vertices: route.coordinates, locked: route.coordinates.length > MAX_EDIT, dirty: false, source: route.source }));
      setMode("view");
      say("ok", `นำเข้า ${f.name} แล้ว`);
      router.refresh();
    } catch (e) {
      say("err", e instanceof Error ? e.message : "นำเข้าไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }
  async function useEventRoute() {
    setBusy(true);
    try {
      const route = await call("PUT", JSON.stringify({ fromEvent: true }));
      if (route) patch(active, () => ({ vertices: route.coordinates, locked: route.coordinates.length > MAX_EDIT, dirty: false, source: route.source }));
      say("ok", "คัดลอกเส้นทางทั้งงานมาแล้ว");
      router.refresh();
    } catch (e) {
      say("err", e instanceof Error ? e.message : "คัดลอกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  // เตือนก่อนออกจากหน้าถ้ายังไม่บันทึก
  useEffect(() => {
    const dirty = dists.some((d) => d.dirty);
    const h = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dists]);

  if (!dists.length)
    return <p className="rounded-[var(--radius-card)] border border-dashed border-ink/30 p-6 text-center text-sm text-smoke">งานนี้ยังไม่มีระยะ เพิ่มระยะในหน้าแก้ไขงานก่อน แล้วกลับมาวาดเส้นทาง</p>;

  const km = cur ? lineKm(cur.vertices) : 0;
  const diffM = cur && cur.km ? (km - cur.km) * 1000 : null;
  const warn = diffM !== null && Math.abs(diffM) > Math.max(100, cur.km * 50);

  return (
    <div className="relative h-[calc(100dvh-20rem)] min-h-[380px] overflow-hidden md:h-[calc(100dvh-12rem)] md:rounded-[var(--radius-card)] md:border md:border-bone-2">
      <div ref={box} className="h-full w-full" />

      {/* แผงบน: เลือกระยะ + ระยะที่วัดได้ */}
      <div className="absolute inset-x-2 top-2 z-10 space-y-2">
        <div className="flex gap-1.5 overflow-x-auto pb-0.5" role="tablist" aria-label="เลือกระยะ">
          {dists.map((d, i) => (
            <button
              key={d.id}
              type="button"
              role="tab"
              aria-selected={i === active}
              onClick={() => setActive(i)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold shadow ${i === active ? "bg-navy text-[#f3f2ec]" : "bg-surface text-ink"}`}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: d.color }} aria-hidden="true" />
              {d.label}
              {d.vertices.length > 1 ? <span className="tabular-nums opacity-70">{lineKm(d.vertices).toFixed(1)}</span> : null}
              {d.dirty ? <span title="ยังไม่บันทึก" aria-label="ยังไม่บันทึก">•</span> : null}
            </button>
          ))}
        </div>
        {cur ? (
          <div className="inline-flex flex-wrap items-baseline gap-x-2 rounded-xl bg-surface/95 px-3 py-1.5 text-sm shadow">
            <b className="font-display text-lg tabular-nums">{km.toFixed(2)} กม.</b>
            <span className={`text-xs ${warn ? "font-semibold text-danger" : "text-smoke"}`}>
              ประกาศ {cur.km} กม.{diffM !== null && cur.vertices.length > 1 ? ` · ${diffM >= 0 ? "+" : ""}${Math.round(diffM)} ม.` : ""}
            </span>
            <span className="text-xs text-smoke">
              {cur.vertices.length} จุด{cur.locked ? " · จากไฟล์ (จุดเยอะ แก้ทีละจุดไม่ได้)" : ""}
              {isLoop(cur.vertices) ? " · วนรอบ" : ""}
            </span>
          </div>
        ) : null}
        {mode === "draw" && cur && !cur.locked ? <p className="inline-block rounded-lg bg-navy/85 px-2.5 py-1 text-xs text-white">แตะบนแผนที่เพื่อเพิ่มจุดต่อจากจุดสุดท้าย</p> : null}
        {msg ? (
          <p role={msg.kind === "err" ? "alert" : "status"} className={`inline-block rounded-lg px-2.5 py-1 text-xs font-semibold text-white ${msg.kind === "err" ? "bg-danger-strong" : "bg-[#16a34a]"}`}>
            {msg.text}
          </p>
        ) : null}
      </div>

      {/* แถบเครื่องมือล่าง */}
      {canEdit && cur ? (
        <div className="absolute inset-x-2 bottom-8 z-10 flex items-center gap-1.5 rounded-2xl bg-surface/95 p-2 shadow-lg">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
          <div className="flex shrink-0 rounded-full bg-surface-2 p-0.5" role="radiogroup" aria-label="โหมด">
            {(["draw", "edit", "view"] as Mode[]).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                disabled={m !== "view" && cur.locked}
                onClick={() => setMode(m)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold disabled:opacity-40 ${mode === m ? "bg-navy text-[#f3f2ec]" : "text-ink"}`}
              >
                {m === "draw" ? "วาด" : m === "edit" ? "แก้จุด" : "ดู"}
              </button>
            ))}
          </div>
          <Tool onClick={undo} disabled={!cur.vertices.length || cur.locked}>ย้อน</Tool>
          <Tool onClick={closeLoop} disabled={cur.vertices.length < 3 || isLoop(cur.vertices)}>ปิดลูป</Tool>
          <Tool onClick={outBack} disabled={cur.vertices.length < 2}>ไป-กลับ</Tool>
          <Tool onClick={() => fileRef.current?.click()} disabled={busy}>GPX/KML</Tool>
          {eventRoute ? <Tool onClick={useEventRoute} disabled={busy}>ใช้เส้นทางทั้งงาน</Tool> : null}
          <Tool onClick={clear} disabled={!cur.vertices.length}>ล้าง</Tool>
          </div>
          <button type="button" onClick={save} disabled={busy || !cur.dirty} className="h-9 shrink-0 rounded-full bg-lime px-4 text-sm font-semibold text-navy disabled:opacity-40">
            {busy ? "กำลังบันทึก…" : "บันทึก"}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".gpx,.kml,application/gpx+xml,application/vnd.google-earth.kml+xml"
            className="hidden"
            aria-label="นำเข้าไฟล์ GPX หรือ KML"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importFile(f);
              e.target.value = "";
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

function Tool({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="h-9 shrink-0 whitespace-nowrap rounded-full border border-bone-2 bg-surface px-3 text-xs font-semibold text-ink disabled:opacity-40">
      {children}
    </button>
  );
}
