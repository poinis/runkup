"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import { type GeoJSONSource, type Map as MlMap, type Marker } from "maplibre-gl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createOpsMap, drawRoutes } from "./ops-map";
import { projectOnLine, segKm, type LngLat } from "@/lib/ops-geo";
import { STATION_KINDS, type StationKind } from "@/lib/ops-stations";
import { turnArrow, turnLabel, type RouteGuide } from "@/lib/ops-turns";

// โหมดนำเสนอ (ยกพฤติกรรมจาก RunOps present.js): หน้าปก → เลือกหมวด → บินทีละจุด 3D · เล่นอัตโนมัติ · เล่นเส้นทางสไตล์ Strava
export type PresentData = {
  public: boolean;
  event: { id: number; title: string; date: string; startTime: string; locationName: string; province: string; schedule: string | null };
  teams: { key: string; name: string; color: string }[];
  distances: { id: number; label: string; distanceM: number; color: string; coords: LngLat[]; guide?: RouteGuide | null }[];
  landmarks?: Lm[];
  stations: { id: number; kind: string; team: string; code: string | null; name: string; lng: number; lat: number; kmMark: number | null; shiftStart: string | null; shiftEnd: string | null; note: string | null; needCount: number | null; people: { name: string; rank: string | null; role: string }[] }[];
};
export type Lm = { id: number; name: string; subtitle: string | null; detail: string | null; icon: string; color: string; lng: number; lat: number; photoUrl: string | null; credit: string | null; creditUrl: string | null; hold: number; play: boolean };
type Station = PresentData["stations"][number];
type Slide = { kind: "chapter"; key: string; title: string; sub: string } | { kind: "station"; s: Station; chapter: string } | { kind: "lm"; l: Lm; chapter: string } | { kind: "turn"; pt: LngLat; bearing: number; color: string; title: string; code: string; body: string; chapter: string };
const esc = (t: string) => t.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);

// หมุดแลนด์มาร์ก: ไอคอน/รูปวงกลม + ชื่อ เหนือก้าน
export function landmarkPin(l: Pick<Lm, "name" | "icon" | "color" | "photoUrl">, hot = false): HTMLElement {
  const el = document.createElement("div");
  const ic = l.photoUrl
    ? `<span style="display:block;width:30px;height:30px;border-radius:50%;border:3px solid ${l.color};background:#fff center/cover url('${esc(l.photoUrl)}')"></span>`
    : `<span style="display:flex;width:30px;height:30px;border-radius:50%;align-items:center;justify-content:center;background:${l.color};color:#fff;font-size:15px;border:2px solid #fff">${esc(l.icon)}</span>`;
  el.style.cssText = `display:flex;flex-direction:column;align-items:center;transform:scale(${hot ? 1.2 : 1});transition:transform .3s`;
  el.innerHTML = `<span style="display:flex;align-items:center;gap:4px;padding:2px 8px 2px 2px;border-radius:999px;background:rgba(255,255,255,.96);box-shadow:0 2px 6px rgba(0,0,0,.35);font:600 12px/1.15 Kanit,system-ui,sans-serif;color:#0a1130;white-space:nowrap">${ic}${esc(l.name)}</span><span style="width:2px;height:10px;background:${l.color}"></span>`;
  el.title = l.name;
  return el;
}

const kindOf = (k: string) => STATION_KINDS[(k as StationKind) in STATION_KINDS ? (k as StationKind) : "other"];
const small = () => typeof window !== "undefined" && (window.innerWidth < 700 || window.innerHeight < 520);
const thDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const headingOf = (a: LngLat, b: LngLat) => (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI;

type Path = { coords: LngLat[]; cum: number[]; total: number };
function pathOf(coords: LngLat[]): Path {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + segKm(coords[i - 1], coords[i]));
  return { coords, cum, total: cum[cum.length - 1] };
}
function atKm(P: Path, km: number): { pt: LngLat; i: number } {
  const k = Math.max(0, Math.min(P.total, km));
  for (let i = 1; i < P.coords.length; i++)
    if (P.cum[i] >= k) {
      const t = (k - P.cum[i - 1]) / (P.cum[i] - P.cum[i - 1] || 1);
      const a = P.coords[i - 1];
      const b = P.coords[i];
      return { pt: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], i };
    }
  return { pt: P.coords[P.coords.length - 1], i: P.coords.length - 1 };
}
function kmOn(P: Path, pt: LngLat, hint: number | null, maxKm: number): number | null {
  let best: { km: number; score: number } | null = null;
  for (let i = 0; i < P.coords.length; i++) {
    const d = segKm(P.coords[i], pt);
    if (d > maxKm) continue;
    const score = hint != null ? Math.abs(P.cum[i] - hint) : d;
    if (!best || score < best.score) best = { km: P.cum[i], score };
  }
  return best ? best.km : null;
}

function chapterOf(s: Station, teams: PresentData["teams"]): string {
  if (s.kind === "water") return "water";
  if (s.kind === "medical") return "medical";
  if (s.team !== "volunteer" && teams.some((t) => t.key === s.team)) return `team:${s.team}`;
  return "other";
}

export function Present({ data, initialAuto, initialReplay, backHref }: { data: PresentData; initialAuto?: number | null; initialReplay?: string | null; backHref?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const markers = useRef(new Map<number, Marker>());
  const [ready, setReady] = useState(false);
  const [cover, setCover] = useState(!initialReplay);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [slides, setSlides] = useState<Slide[]>([]);
  const [idx, setIdx] = useState(-1);
  const [auto, setAuto] = useState<number | null>(null);
  const [is3d, setIs3d] = useState(true);
  const [replay, setReplay] = useState<{ distId: number; km: number; total: number; paused: boolean; next?: string | null } | null>(null);
  const [info, setInfo] = useState<{ s: Station; km: number | null } | null>(null);
  const [lmInfo, setLmInfo] = useState<{ l: Lm; km: number | null; hold: number } | null>(null);
  const lmMarkers = useRef(new Map<number, Marker>());
  const landmarks = useMemo(() => data.landmarks ?? [], [data]);
  const [callouts, setCallouts] = useState<{ id: number; icon: string; text: string; color: string }[]>([]);
  const rp = useRef<{ P: Path; color: string; head: Marker; secs: number; elapsed: number; last: number; bearing: number; zoom: number; events: { km: number; s?: Station; l?: Lm; icon?: string; text?: string }[]; next: number; req: number; paused: boolean; distId: number; holdLm?: boolean; holdTimer?: number; guide: RouteGuide | null; lastDraw?: number } | null>(null);

  // หมวด
  const chapters = useMemo(() => {
    const list: { key: string; title: string; icon: string; count: number }[] = [];
    const guided = data.distances.filter((d) => d.guide);
    if (guided.length) list.push({ key: "route", title: "เส้นทาง", icon: "🏃", count: guided.length });
    if (landmarks.length) list.push({ key: "landmark", title: "แลนด์มาร์ก", icon: "🏛", count: landmarks.length });
    const count = (k: string) => data.stations.filter((s) => chapterOf(s, data.teams) === k).length;
    if (count("water")) list.push({ key: "water", title: "จุดน้ำ", icon: "💧", count: count("water") });
    if (count("medical")) list.push({ key: "medical", title: "แพทย์ / พยาบาล", icon: "✚", count: count("medical") });
    for (const t of data.teams) {
      const k = `team:${t.key}`;
      if (count(k)) list.push({ key: k, title: t.name, icon: "👥", count: count(k) });
    }
    if (count("other")) list.push({ key: "other", title: "อื่นๆ", icon: "●", count: count("other") });
    return list;
  }, [data, landmarks]);
  useEffect(() => setPicked(new Set(chapters.map((c) => c.key))), [chapters]);

  // ---------- แผนที่ ----------
  useEffect(() => {
    if (!box.current) return;
    const all = [...data.distances.flatMap((d) => d.coords), ...data.stations.map((s) => [s.lng, s.lat] as LngLat), ...(data.landmarks ?? []).map((l) => [l.lng, l.lat] as LngLat)];
    const { map, destroy } = createOpsMap(box.current, all[0] ?? [100.5018, 13.7563], (m) => {
      const src = Object.keys(m.getStyle().sources).find((k) => m.getStyle().sources[k].type === "vector");
      const firstSymbol = m.getStyle().layers.find((l) => l.type === "symbol")?.id;
      if (src)
        m.addLayer(
          {
            id: "buildings-3d",
            type: "fill-extrusion",
            source: src,
            "source-layer": "building",
            minzoom: 13,
            paint: {
              "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 10], 0, "#e7e5e4", 60, "#cbd5e1", 200, "#94a3b8"],
              "fill-extrusion-height": ["coalesce", ["get", "render_height"], 10],
              "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
              "fill-extrusion-opacity": 0.55,
            },
          },
          firstSymbol,
        );
      m.addSource("replay", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({ id: "replay-casing", type: "line", source: "replay", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffffff", "line-width": 13 } });
      m.addLayer({ id: "replay-line", type: "line", source: "replay", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": 8 } });
      drawRoutes(m, data.distances.map((d) => ({ color: d.color, coords: d.coords })), -1, false);
      setReady(true);
    });
    mapRef.current = map;
    return () => {
      if (rp.current) cancelAnimationFrame(rp.current.req);
      destroy();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const overview = useCallback(
    (anim = true) => {
      const map = mapRef.current;
      if (!map) return;
      const c = [...data.distances.flatMap((d) => d.coords), ...data.stations.map((s) => [s.lng, s.lat] as LngLat), ...(data.landmarks ?? []).map((l) => [l.lng, l.lat] as LngLat)];
      if (!c.length) return;
      const b = c.reduce((bb, p) => bb.extend(p), new maplibregl.LngLatBounds(c[0], c[0]));
      map.fitBounds(b, { padding: small() ? 40 : 80, pitch: is3d ? 50 : 0, bearing: is3d ? -17 : 0, duration: anim ? 1200 : 0 });
    },
    [data, is3d],
  );
  useEffect(() => {
    if (ready) overview(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // หมุดจุด
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    markers.current.forEach((m) => m.remove());
    markers.current.clear();
    const cur = slides[idx];
    for (const s of data.stations) {
      const k = kindOf(s.kind);
      const on = (cur?.kind === "station" && cur.s.id === s.id) || info?.s.id === s.id;
      const el = document.createElement("div");
      el.style.cssText = `display:flex;align-items:center;gap:3px;padding:2px 7px 2px 3px;border-radius:999px;background:${on ? "#0a1130" : "rgba(255,255,255,.95)"};color:${on ? "#fff" : "#0a1130"};border:2px solid ${k.color};box-shadow:0 1px 4px rgba(0,0,0,.35);font:700 11px/1 Kanit,system-ui,sans-serif;transform:scale(${on ? 1.25 : 1});transition:transform .3s`;
      el.innerHTML = `<span style="display:flex;width:18px;height:18px;border-radius:50%;align-items:center;justify-content:center;background:${k.color};color:#fff;font-size:10px">${k.icon}</span>${(s.code ?? "").replace(/[<>&]/g, "")}`;
      el.title = s.name;
      markers.current.set(s.id, new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat([s.lng, s.lat]).addTo(map));
    }
  }, [ready, data, slides, idx, info]);

  // หมุดแลนด์มาร์ก
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    lmMarkers.current.forEach((m) => m.remove());
    lmMarkers.current.clear();
    const cur = slides[idx];
    for (const l of landmarks) {
      const hot = (cur?.kind === "lm" && cur.l.id === l.id) || lmInfo?.l.id === l.id;
      const el = landmarkPin(l, hot);
      el.style.cursor = "pointer";
      el.addEventListener("click", () => setLmInfo({ l, km: null, hold: 0 }));
      lmMarkers.current.set(l.id, new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat([l.lng, l.lat]).addTo(map));
    }
  }, [ready, landmarks, slides, idx, lmInfo]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !map.getLayer("buildings-3d")) return;
    map.setLayoutProperty("buildings-3d", "visibility", is3d && !replay ? "visible" : "none");
  }, [ready, is3d, replay]);

  // ---------- สไลด์ ----------
  function start() {
    const out: Slide[] = [];
    for (const c of chapters.filter((x) => picked.has(x.key))) {
      if (c.key === "route") {
        const ds = data.distances.filter((d) => d.guide);
        out.push({ kind: "chapter", key: c.key, title: `${c.icon} ${c.title}`, sub: ds.map((d) => `${d.label} ${d.guide!.total.toFixed(1)} กม. · เลี้ยว ${d.guide!.turns.length} ครั้ง`).join(" · ") });
        for (const d of ds) {
          const g = d.guide!;
          const first = g.turns[0];
          out.push({ kind: "turn", pt: g.start.pt, bearing: g.start.heading, color: d.color, chapter: c.title, title: `🏁 ปล่อยตัว ${d.label}`, code: g.start.road ?? "", body: `ออกตัวมุ่งหน้าทิศ${g.start.compass}${first ? ` วิ่งตรงไป ${first.km.toFixed(1)} กม. ถึงทางเลี้ยวแรก` : ""}` });
          g.turns.forEach((t, i) => {
            const next = g.turns[i + 1];
            out.push({
              kind: "turn",
              pt: t.pt,
              bearing: t.headingAfter,
              color: d.color,
              chapter: c.title,
              title: `${turnArrow(t)} ${turnLabel(t)}`,
              code: `${d.label} · กม. ${t.km.toFixed(1)}${t.from ? ` · จาก ${t.from}` : ""}`,
              body: `${t.roads.length >= 2 ? `แยก ${t.roads[0]} × ${t.roads[1]} · ` : ""}${next ? `อีก ${(next.km - t.km).toFixed(1)} กม. ${turnLabel(next)}` : `อีก ${(g.total - t.km).toFixed(1)} กม. ถึงเส้นชัย`}`,
            });
          });
          out.push({ kind: "turn", pt: g.finish.pt, bearing: g.turns.length ? g.turns[g.turns.length - 1].headingAfter : g.start.heading, color: d.color, chapter: c.title, title: `🏁 เส้นชัย ${d.label}`, code: `${g.total.toFixed(2)} กม.${g.finish.road ? ` · ${g.finish.road}` : ""}`, body: g.loop ? "จุดเดียวกับปล่อยตัว" : "" });
        }
        continue;
      }
      if (c.key === "landmark") {
        out.push({ kind: "chapter", key: c.key, title: `${c.icon} ${c.title}`, sub: `${landmarks.length} แห่งที่วิ่งผ่าน` });
        landmarks.forEach((l) => out.push({ kind: "lm", l, chapter: c.title }));
        continue;
      }
      const list = data.stations.filter((s) => chapterOf(s, data.teams) === c.key);
      const people = list.reduce((n, s) => n + s.people.length, 0);
      out.push({ kind: "chapter", key: c.key, title: `${c.icon} ${c.title}`, sub: `${list.length} จุด${data.public ? "" : ` · ทีมงาน ${people} คน`}` });
      list.forEach((s) => out.push({ kind: "station", s, chapter: c.title }));
    }
    setSlides(out);
    setCover(false);
    setIdx(out.length ? 0 : -1);
  }
  const goTo = useCallback(
    (i: number) => {
      const map = mapRef.current;
      if (!map || !slides.length) return;
      const n = ((i % slides.length) + slides.length) % slides.length;
      setIdx(n);
      setInfo(null);
      setLmInfo(null);
      const s = slides[n];
      if (s.kind === "turn") {
        map.flyTo({ center: s.pt, zoom: 17, pitch: is3d ? 60 : 0, bearing: is3d ? s.bearing : 0, duration: 1400, essential: true, offset: small() ? [0, -90] : [-160, 20] });
        return;
      }
      if (s.kind === "lm") {
        map.flyTo({ center: [s.l.lng, s.l.lat], zoom: 16.4, pitch: is3d ? 60 : 0, bearing: is3d ? -20 : 0, duration: 1400, essential: true, offset: small() ? [0, -110] : [-180, 30] });
        return;
      }
      if (s.kind === "chapter") {
        const pts = s.key === "route" ? data.distances.flatMap((d) => d.coords) : s.key === "landmark" ? landmarks.map((l) => [l.lng, l.lat] as LngLat) : data.stations.filter((x) => chapterOf(x, data.teams) === s.key).map((x) => [x.lng, x.lat] as LngLat);
        if (pts.length === 1) map.flyTo({ center: pts[0], zoom: 15, duration: 1200 });
        else if (pts.length > 1) map.fitBounds(pts.reduce((b, p) => b.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0])), { padding: small() ? 50 : 100, pitch: is3d ? 50 : 0, bearing: is3d ? -17 : 0, duration: 1200 });
        return;
      }
      map.flyTo({ center: [s.s.lng, s.s.lat], zoom: 16.4, pitch: is3d ? 60 : 0, bearing: is3d ? -25 + (n % 3) * 15 : 0, duration: 1400, essential: true, offset: small() ? [0, -90] : [-160, 20] });
    },
    [slides, data, is3d, landmarks],
  );
  useEffect(() => {
    if (slides.length) goTo(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slides]);
  useEffect(() => {
    if (!auto || !slides.length || replay) return;
    const t = window.setTimeout(() => goTo(idx + 1), auto * 1000);
    return () => window.clearTimeout(t);
  }, [auto, slides, idx, goTo, replay]);

  // ---------- เล่นเส้นทาง ----------
  const callout = (icon: string, text: string, color: string) => {
    const id = Date.now() + Math.random();
    setCallouts((xs) => [...xs.slice(small() ? -0 : -2), { id, icon, text, color }]);
    window.setTimeout(() => setCallouts((xs) => xs.filter((x) => x.id !== id)), 3800);
  };
  const frame = useCallback(function frameFn(now: number) {
    const r = rp.current;
    const map = mapRef.current;
    if (!r || r.paused || !map) return;
    r.elapsed += now - r.last;
    r.last = now;
    const u = Math.min(1, r.elapsed / (r.secs * 1000));
    const km = r.P.total * u;
    const a = atKm(r.P, km);
    const drawn = [...r.P.coords.slice(0, a.i), a.pt];
    // อัปเดตเส้นที่วิ่งแล้ว ~8 ครั้ง/วิ (maplibre v6 ส่ง setData ไป worker ทุกครั้ง ถ้าทุกเฟรมแผนที่จะโหลดไม่ทัน)
    if (now - (r.lastDraw ?? 0) > 120 || u >= 1) {
      r.lastDraw = now;
      (map.getSource("replay") as GeoJSONSource).setData({ type: "FeatureCollection", features: [{ type: "Feature", properties: { color: r.color }, geometry: { type: "LineString", coordinates: drawn.length > 1 ? drawn : [drawn[0], drawn[0]] } }] });
    }
    r.head.setLngLat(a.pt);
    const back = atKm(r.P, Math.max(0, km - 0.35)).pt;
    const target = headingOf(back, a.pt);
    const diff = ((target - r.bearing + 540) % 360) - 180;
    r.bearing = (r.bearing + diff * 0.04 + 360) % 360;
    map.jumpTo({ center: atKm(r.P, Math.max(0, km - 0.12)).pt, bearing: r.bearing, pitch: 55 });
    const nt = r.guide?.turns.find((t) => t.km > km + 0.01);
    setReplay((x) => (x ? { ...x, km, next: r.guide ? (nt ? `${turnArrow(nt)} ${turnLabel(nt)} ใน ${(nt.km - km).toFixed(1)} กม.` : `🏁 เส้นชัยใน ${(r.P.total - km).toFixed(1)} กม.`) : null } : x));
    while (r.next < r.events.length && r.events[r.next].km <= km) {
      const ev = r.events[r.next++];
      if (ev.l) {
        const l = ev.l;
        if (l.play) {
          // ถึงแลนด์มาร์ก: หยุด ซูมเข้า เด้งการ์ดตามเวลาที่ตั้ง แล้ววิ่งต่อเอง
          r.paused = true;
          r.holdLm = true;
          setInfo(null);
          setLmInfo({ l, km: ev.km, hold: l.hold });
          map.easeTo({ center: [l.lng, l.lat], zoom: small() ? 16 : 16.6, pitch: 62, bearing: r.bearing, duration: 1200, offset: small() ? [0, -120] : [-200, 40] });
          r.holdTimer = window.setTimeout(() => {
            if (rp.current !== r || !r.holdLm) return;
            r.holdLm = false;
            r.paused = false;
            setLmInfo(null);
            r.last = performance.now();
            r.req = requestAnimationFrame(frameFn);
          }, l.hold * 1000 + 700);
          return;
        }
        setLmInfo({ l, km: ev.km, hold: 0 });
        window.setTimeout(() => setLmInfo((x) => (x?.l.id === l.id ? null : x)), 6000);
        continue;
      }
      if (ev.s) setInfo({ s: ev.s, km: ev.km });
      else callout(ev.icon ?? "🏁", ev.text ?? "", r.color);
    }
    if (u < 1) r.req = requestAnimationFrame(frameFn);
    else {
      callout("🏁", "เส้นชัย", r.color);
      window.setTimeout(() => {
        const b = r.P.coords.reduce((bb, p) => bb.extend(p), new maplibregl.LngLatBounds(r.P.coords[0], r.P.coords[0]));
        mapRef.current?.fitBounds(b, { padding: small() ? 40 : 80, pitch: 45, bearing: -17, duration: 2500 });
        setReplay((x) => (x ? { ...x, paused: true, km: x.total } : x));
      }, 2000);
    }
  }, []);

  const stopReplay = useCallback(() => {
    const r = rp.current;
    const map = mapRef.current;
    if (r) {
      cancelAnimationFrame(r.req);
      window.clearTimeout(r.holdTimer);
      r.head.remove();
    }
    rp.current = null;
    if (map?.getSource("replay")) (map.getSource("replay") as GeoJSONSource).setData({ type: "FeatureCollection", features: [] });
    if (map?.getLayer("routes-line")) {
      map.setPaintProperty("routes-line", "line-opacity", ["case", ["get", "active"], 1, 0.45]);
      map.setPaintProperty("routes-casing", "line-opacity", ["case", ["get", "active"], 1, 0.6]);
    }
    setReplay(null);
    setInfo(null);
    setLmInfo(null);
  }, []);

  const startReplay = useCallback(
    (distId?: number) => {
      const map = mapRef.current;
      const d = data.distances.find((x) => x.id === distId) ?? data.distances[0];
      if (!map || !d) return;
      stopReplay();
      setCover(false);
      setAuto(null);
      setIdx(-1);
      const P = pathOf(d.coords);
      const secs = Math.max(20, Math.min(90, Math.round(P.total * 4)));
      map.setPaintProperty("routes-line", "line-opacity", 0.25);
      map.setPaintProperty("routes-casing", "line-opacity", 0.25);
      const el = document.createElement("div");
      el.style.cssText = `width:18px;height:18px;border-radius:50%;background:${d.color};border:4px solid #fff;box-shadow:0 0 0 6px ${d.color}55`;
      const head = new maplibregl.Marker({ element: el }).setLngLat(P.coords[0]).addTo(map);
      const zoom = (P.total > 15 ? 14.2 : P.total > 7 ? 14.8 : 15.4) - (small() ? 0.5 : 0);
      const h0 = headingOf(P.coords[0], P.coords[Math.min(5, P.coords.length - 1)]);
      map.jumpTo({ center: P.coords[0], zoom, pitch: 55, bearing: h0 });
      const events: { km: number; s?: Station; l?: Lm; icon?: string; text?: string }[] = [];
      for (let k = 1; k < P.total; k++) events.push({ km: k, icon: "🏁", text: `กิโลเมตรที่ ${k}` });
      for (const s of data.stations) {
        const km = kmOn(P, [s.lng, s.lat], s.kmMark, 0.06);
        if (km != null) events.push({ km, s });
      }
      for (const t of d.guide?.turns ?? []) events.push({ km: Math.max(0, t.km - 0.03), icon: turnArrow(t), text: turnLabel(t) });
      for (const l of landmarks) {
        const pr = projectOnLine([l.lng, l.lat], P.coords);
        if (pr && pr.offM <= 350) events.push({ km: pr.km, l });
      }
      events.sort((a, b) => a.km - b.km);
      rp.current = { P, color: d.color, head, secs, elapsed: 0, last: performance.now(), bearing: h0, zoom, events, next: 0, req: 0, paused: false, distId: d.id, guide: d.guide ?? null };
      setReplay({ distId: d.id, km: 0, total: P.total, paused: false });
      window.setTimeout(() => {
        if (rp.current && rp.current.distId === d.id) {
          rp.current.last = performance.now();
          rp.current.req = requestAnimationFrame(frame);
        }
      }, 1200);
    },
    [data, frame, stopReplay, landmarks],
  );
  const togglePause = () => {
    const r = rp.current;
    if (!r) return;
    if (r.paused) {
      if (r.holdLm) {
        window.clearTimeout(r.holdTimer);
        r.holdLm = false;
        setLmInfo(null);
      }
      r.paused = false;
      r.last = performance.now();
      r.req = requestAnimationFrame(frame);
    } else {
      r.paused = true;
      cancelAnimationFrame(r.req);
    }
    setReplay((x) => (x ? { ...x, paused: r.paused } : x));
  };

  // เริ่มจาก ?replay= / ?auto=
  useEffect(() => {
    if (!ready) return;
    if (initialReplay) {
      const d = data.distances.find((x) => x.label.toLowerCase() === initialReplay.toLowerCase());
      startReplay(d?.id);
    } else if (initialAuto) {
      start();
      setAuto(Math.max(3, initialAuto));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // คีย์บอร์ด
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (rp.current && e.key === " ") {
        e.preventDefault();
        togglePause();
        return;
      }
      if (e.key === "ArrowRight" || (e.key === " " && !rp.current)) {
        e.preventDefault();
        setAuto(null);
        goTo(idx + 1);
      } else if (e.key === "ArrowLeft") {
        setAuto(null);
        goTo(idx - 1);
      } else if (e.key === "Escape") {
        setAuto(null);
        stopReplay();
        setIdx(-1);
        overview();
      } else if (e.key.toLowerCase() === "r") startReplay(rp.current?.distId);
      else if (e.key.toLowerCase() === "a") setAuto((x) => (x ? null : 10));
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, goTo, overview, startReplay, stopReplay]);

  const cur = slides[idx];
  const lmCard = cur?.kind === "lm" ? { l: cur.l, km: null as number | null, hold: 0, chapter: cur.chapter as string | null } : lmInfo ? { ...lmInfo, chapter: null as string | null } : null;
  const card = lmCard ? null : cur?.kind === "station" ? { s: cur.s, km: cur.s.kmMark, chapter: cur.chapter } : info ? { s: info.s, km: info.km, chapter: null } : null;
  const dist0 = data.distances.find((d) => d.id === replay?.distId);

  return (
    <div className="fixed inset-0 z-50 bg-navy text-[#f3f2ec]">
      <div ref={box} className="h-full w-full" />

      {/* แถบบน */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
        <div className="pointer-events-auto flex items-center gap-2 rounded-2xl bg-navy/85 px-3 py-2 backdrop-blur">
          {backHref ? (
            <a href={backHref} aria-label="กลับห้องควบคุมวันงาน" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-lg">
              ‹
            </a>
          ) : null}
          <div className="min-w-0">
          <div className="text-xs opacity-80">{thDate(data.event.date)}</div>
          <div className="max-w-[60vw] truncate font-display text-lg font-bold leading-tight">{data.event.title}</div>
          </div>
        </div>
        <div className="pointer-events-auto flex flex-wrap justify-end gap-1.5">
          <Btn onClick={() => setCover(true)}>หน้าปก</Btn>
          <Btn onClick={() => setIs3d((x) => !x)} on={is3d}>
            3D
          </Btn>
          {data.distances.length ? (
            <Btn onClick={() => (replay ? stopReplay() : startReplay())} on={Boolean(replay)}>
              {replay ? "หยุดเล่น" : "🏃 เล่นเส้นทาง"}
            </Btn>
          ) : null}
          <Btn onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}>เต็มจอ</Btn>
        </div>
      </div>

      {/* หน้าปก */}
      {cover ? (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-navy/80 p-4 backdrop-blur-sm">
          <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-3xl bg-bone p-6 text-ink">
            <p className="text-sm text-smoke">
              {thDate(data.event.date)} · ปล่อยตัว {data.event.startTime} น.
            </p>
            <h1 className="mt-1 text-3xl font-bold leading-tight">{data.event.title}</h1>
            <p className="text-sm text-ink-2">
              {data.event.locationName}, {data.event.province}
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {data.distances.map((d) => (
                <span key={d.id} className="rounded-full px-3 py-1 text-sm font-bold text-white" style={{ background: d.color }}>
                  {d.label}
                </span>
              ))}
            </div>
            {chapters.length ? (
              <fieldset className="mt-4">
                <legend className="text-sm font-semibold">เลือกหมวดที่จะนำเสนอ</legend>
                <div className="mt-1 grid grid-cols-2 gap-1.5">
                  {chapters.map((c) => (
                    <label key={c.key} className="flex items-center gap-2 rounded-xl border border-bone-2 bg-surface px-3 py-2 text-sm">
                      <input type="checkbox" checked={picked.has(c.key)} onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(c.key); else n.delete(c.key); return n; })} className="accent-track" />
                      {c.icon} {c.title} <span className="ml-auto tabular-nums text-smoke">{c.count}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-2">
              {chapters.length ? (
                <button type="button" onClick={start} disabled={!picked.size} className="h-11 flex-1 rounded-full bg-navy px-5 font-semibold text-[#f3f2ec] disabled:opacity-40">
                  เริ่มนำเสนอ ▶
                </button>
              ) : null}
              {data.distances.length ? (
                <button type="button" onClick={() => startReplay()} className="h-11 flex-1 rounded-full bg-lime px-5 font-semibold text-navy">
                  🏃 เล่นเส้นทาง
                </button>
              ) : null}
            </div>
            <p className="mt-3 text-xs text-smoke">← → เลื่อนจุด · Space หยุด/เล่น · A อัตโนมัติ · R เล่นเส้นทาง · Esc ภาพรวม</p>
          </div>
        </div>
      ) : null}

      {/* สไลด์หัวหมวด */}
      {cur?.kind === "chapter" && !cover ? (
        <div className="absolute inset-x-3 bottom-24 z-10 mx-auto max-w-md rounded-3xl bg-navy/90 p-5 text-center backdrop-blur">
          <div className="font-display text-3xl font-bold">{cur.title}</div>
          <div className="mt-1 opacity-80">{cur.sub}</div>
        </div>
      ) : null}

      {/* การ์ดทางเลี้ยว */}
      {cur?.kind === "turn" && !cover ? (
        <div className="absolute inset-x-3 bottom-24 z-10 rounded-3xl bg-bone p-4 text-ink shadow-2xl sm:inset-x-auto sm:right-4 sm:bottom-20 sm:w-[380px]" style={{ borderTop: `6px solid ${cur.color}` }}>
          <div className="text-xs text-smoke">{cur.chapter}</div>
          <div className="font-display text-2xl font-bold leading-tight">{cur.title}</div>
          {cur.code ? <div className="text-sm text-smoke">{cur.code}</div> : null}
          {cur.body ? <p className="mt-2 text-sm">{cur.body}</p> : null}
        </div>
      ) : null}

      {/* การ์ดแลนด์มาร์ก */}
      {lmCard && !cover ? (
        <div className="absolute inset-x-3 bottom-24 z-10 max-h-[60vh] overflow-y-auto rounded-3xl bg-bone text-ink shadow-2xl sm:inset-x-auto sm:right-4 sm:bottom-20 sm:w-[400px]" style={{ borderTop: `6px solid ${lmCard.l.color}` }}>
          <div className="flex items-start gap-3 p-4 pb-2">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl text-white" style={{ background: lmCard.l.color }} aria-hidden="true">
              {lmCard.l.icon}
            </span>
            <div className="min-w-0 flex-1">
              {lmCard.chapter ? <div className="text-xs text-smoke">{lmCard.chapter}</div> : null}
              <div className="font-display text-xl font-bold leading-tight">{lmCard.l.name}</div>
              {lmCard.l.subtitle ? <div className="text-sm text-smoke">{lmCard.l.subtitle}</div> : null}
            </div>
            <button type="button" onClick={() => setLmInfo(null)} aria-label="ปิด" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full hover:bg-surface-2">
              ✕
            </button>
          </div>
          {lmCard.l.photoUrl ? (
            <figure className="px-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={lmCard.l.photoUrl} alt={lmCard.l.name} className="max-h-56 w-full rounded-2xl object-cover" />
              {lmCard.l.credit ? (
                <figcaption className="mt-1 text-xs text-smoke">
                  ภาพ: {lmCard.l.creditUrl ? <a href={lmCard.l.creditUrl} target="_blank" rel="noreferrer" className="underline">{lmCard.l.credit}</a> : lmCard.l.credit}
                </figcaption>
              ) : null}
            </figure>
          ) : null}
          <div className="p-4 pt-2 text-sm">
            {lmCard.l.detail ? <p className="whitespace-pre-wrap">{lmCard.l.detail}</p> : null}
            {lmCard.km != null ? <p className="mt-1 text-smoke">กิโลเมตรที่ {lmCard.km.toFixed(1)}</p> : null}
          </div>
          {lmCard.hold ? <div className="h-1 origin-left bg-track" style={{ animation: `rk-lm-bar ${lmCard.hold}s linear forwards` }} /> : null}
          <style>{`@keyframes rk-lm-bar { from { transform: scaleX(1) } to { transform: scaleX(0) } }`}</style>
        </div>
      ) : null}

      {/* การ์ดจุด */}
      {card && !cover ? (
        <div className="absolute inset-x-3 bottom-24 z-10 rounded-3xl bg-bone p-4 text-ink shadow-2xl sm:inset-x-auto sm:right-4 sm:bottom-20 sm:w-[380px]">
          {card.chapter ? <div className="text-xs text-smoke">{card.chapter}</div> : null}
          <div className="flex items-center gap-2">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg text-white" style={{ background: kindOf(card.s.kind).color }} aria-hidden="true">
              {kindOf(card.s.kind).icon}
            </span>
            <div className="min-w-0">
              <div className="truncate font-display text-xl font-bold leading-tight">
                {card.s.code ? `${card.s.code} · ` : ""}
                {card.s.name}
              </div>
              <div className="text-sm text-smoke">
                {kindOf(card.s.kind).label}
                {card.km != null ? ` · กม. ${Math.round(card.km * 10) / 10}` : ""}
                {card.s.shiftStart ? ` · ${card.s.shiftStart}–${card.s.shiftEnd ?? ""}` : ""}
              </div>
            </div>
          </div>
          {card.s.note ? <p className="mt-2 text-sm">{card.s.note}</p> : null}
          {card.s.people.length ? (
            <ul className="mt-2 max-h-32 overflow-y-auto text-sm">
              {card.s.people.map((p, i) => (
                <li key={i}>
                  • {p.rank ? `${p.rank} ` : ""}
                  {p.name}
                  {p.role === "lead" ? " (หัวหน้าจุด)" : ""}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {/* HUD เล่นเส้นทาง */}
      {replay && dist0 ? (
        <div className="absolute left-3 top-20 z-10 rounded-2xl bg-navy/85 px-3 py-2 backdrop-blur">
          <div className="text-xs opacity-80">{dist0.label}</div>
          <div className="font-display text-3xl font-bold tabular-nums">
            {replay.km.toFixed(1)} <span className="text-sm font-medium">/ {replay.total.toFixed(1)} กม.</span>
          </div>
          {replay.next ? <div className="mt-0.5 max-w-[60vw] truncate text-sm font-semibold text-lime">{replay.next}</div> : null}
          <div className="mt-1 flex gap-1">
            {data.distances.map((d) => (
              <button key={d.id} type="button" onClick={() => startReplay(d.id)} className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: d.id === dist0.id ? d.color : "rgba(255,255,255,.15)" }}>
                {d.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="pointer-events-none absolute left-3 bottom-24 z-10 space-y-1.5 sm:bottom-20" aria-live="polite">
        {callouts.map((c) => (
          <div key={c.id} className="flex items-center gap-2 rounded-full bg-navy/90 px-3 py-1.5 text-sm font-semibold" style={{ borderLeft: `6px solid ${c.color}` }}>
            <span aria-hidden="true">{c.icon}</span>
            {c.text}
          </div>
        ))}
      </div>

      {/* แถบล่าง */}
      {!cover ? (
        <div className="absolute inset-x-0 bottom-0 z-10 flex items-center justify-center gap-2 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          {replay ? (
            <Btn onClick={togglePause}>{replay.paused ? "▶ เล่นต่อ" : "❚❚ หยุดชั่วคราว"}</Btn>
          ) : slides.length ? (
            <>
              <Btn onClick={() => { setAuto(null); goTo(idx - 1); }}>←</Btn>
              <span className="rounded-full bg-navy/85 px-3 py-2 text-sm tabular-nums">
                {idx + 1} / {slides.length}
              </span>
              <Btn onClick={() => { setAuto(null); goTo(idx + 1); }}>→</Btn>
              <Btn onClick={() => setAuto((x) => (x ? null : 10))} on={Boolean(auto)}>
                {auto ? "⏸ หยุด" : "▶ อัตโนมัติ"}
              </Btn>
              <Btn onClick={() => { setAuto(null); setIdx(-1); overview(); }}>ภาพรวม</Btn>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function Btn({ onClick, on, children }: { onClick: () => void; on?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className={`h-10 rounded-full px-4 text-sm font-semibold shadow ${on ? "bg-lime text-navy" : "bg-navy/85 text-[#f3f2ec] backdrop-blur"}`}>
      {children}
    </button>
  );
}
