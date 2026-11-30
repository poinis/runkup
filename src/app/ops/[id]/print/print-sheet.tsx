"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import { OPS_STYLE } from "@/components/ops/ops-map";
import type { PresentData } from "@/components/ops/present";
import { PrintButton } from "@/components/ops/print-button";
import type { LngLat } from "@/lib/ops-geo";
import { STATION_KINDS, type StationKind } from "@/lib/ops-stations";

const kindOf = (k: string) => STATION_KINDS[(k as StationKind) in STATION_KINDS ? (k as StationKind) : "other"];
const thDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const esc = (s: string) => s.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);

export function PrintSheet({ data, runners }: { data: PresentData; runners: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [sign, setSign] = useState(true);
  const [stamp, setStamp] = useState("");
  useEffect(() => setStamp(`ข้อมูล ณ ${new Date().toLocaleString("th-TH")}`), []);

  useEffect(() => {
    if (!box.current) return;
    const all: LngLat[] = [...data.distances.flatMap((d) => d.coords), ...data.stations.map((s) => [s.lng, s.lat] as LngLat)];
    const map = new maplibregl.Map({ container: box.current, style: OPS_STYLE, center: all[0] ?? [100.5018, 13.7563], zoom: 13, attributionControl: { compact: false }, canvasContextAttributes: { preserveDrawingBuffer: true } });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.on("load", () => {
      map.addSource("routes", {
        type: "geojson",
        data: { type: "FeatureCollection", features: data.distances.map((d) => ({ type: "Feature", properties: { color: d.color }, geometry: { type: "LineString", coordinates: d.coords } })) },
      });
      map.addLayer({ id: "routes-casing", type: "line", source: "routes", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#fff", "line-width": 7 } });
      map.addLayer({ id: "routes-line", type: "line", source: "routes", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": 4 } });
      for (const s of data.stations) {
        const k = kindOf(s.kind);
        const el = document.createElement("div");
        el.style.cssText = `display:flex;align-items:center;gap:2px;padding:1px 5px 1px 2px;border-radius:999px;background:#fff;border:2px solid ${k.color};font:700 10px/1 Kanit,system-ui,sans-serif;color:#0a1130;-webkit-print-color-adjust:exact;print-color-adjust:exact`;
        el.innerHTML = `<span style="display:flex;width:15px;height:15px;border-radius:50%;align-items:center;justify-content:center;background:${k.color};color:#fff;font-size:9px">${k.icon}</span>${esc(s.code ?? "")}`;
        new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat([s.lng, s.lat]).addTo(map);
      }
      if (all.length) map.fitBounds(all.reduce((b, p) => b.extend(p), new maplibregl.LngLatBounds(all[0], all[0])), { padding: 50, duration: 0 });
    });
    const fit = () => map.resize();
    window.addEventListener("beforeprint", fit);
    window.addEventListener("afterprint", fit);
    return () => {
      window.removeEventListener("beforeprint", fit);
      window.removeEventListener("afterprint", fit);
      map.remove();
    };
  }, [data]);

  const byTeam = useMemo(() => {
    const order = data.teams.map((t) => t.key);
    const keys = [...new Set(data.stations.map((s) => s.team))].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
    return keys.map((k) => ({ team: data.teams.find((t) => t.key === k) ?? { key: k, name: k, color: "#64748b" }, stations: data.stations.filter((s) => s.team === k) }));
  }, [data]);
  const kinds = [...new Set(data.stations.map((s) => s.kind))];
  const need = data.stations.reduce((n, s) => n + (s.needCount ?? 0), 0);
  const assigned = data.stations.reduce((n, s) => n + s.people.length, 0);

  const Head = () => (
    <div className="flex items-end justify-between gap-4 border-b-2 border-ink pb-2">
      <div>
        <h1 className="text-2xl font-bold leading-tight">{data.event.title}</h1>
        <p className="text-sm">
          {thDate(data.event.date)} · ปล่อยตัว {data.event.startTime} น. · {data.event.locationName}
        </p>
      </div>
      <p className="text-xs text-smoke">{stamp}</p>
    </div>
  );

  return (
    <div className="a3">
      <style>{`@media print { @page { size: A3 landscape; margin: 10mm } .a3-page { break-after: page; border: 0 !important; padding: 0 !important } .a3-page:last-child { break-after: auto } .a3-map { height: 225mm !important } * { -webkit-print-color-adjust: exact; print-color-adjust: exact } }`}</style>
      <div className="mb-3 flex flex-wrap items-center gap-3 print:hidden">
        <p className="min-w-0 flex-1 text-sm text-ink-2">เลื่อน/ซูมแผนที่ให้พอดีก่อนพิมพ์ ตั้งกระดาษ A3 แนวนอน</p>
        <label className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" checked={sign} onChange={(e) => setSign(e.target.checked)} className="h-4 w-4 accent-track" />
          ช่องลงชื่อ
        </label>
        <PrintButton label="พิมพ์ผัง" />
      </div>

      <section className="a3-page rounded-[var(--radius-card)] border border-bone-2 bg-white p-4 text-ink">
        <Head />
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {[
            [data.distances.map((d) => d.label).join(" / ") || "–", "ระยะ"],
            [runners.toLocaleString("th-TH"), "นักวิ่ง"],
            [String(data.stations.length), "จุดประจำการ"],
            [`${assigned}/${need}`, "คนลงจุด / ต้องการ"],
          ].map(([v, l]) => (
            <span key={l}>
              <b className="text-base">{v}</b> {l}
            </span>
          ))}
        </div>
        <div ref={box} className="a3-map mt-2 h-[70vh] min-h-[420px] w-full overflow-hidden rounded-xl border border-bone-2" />
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {data.distances.map((d) => (
            <span key={d.id} className="flex items-center gap-1.5">
              <span className="inline-block h-1.5 w-6 rounded" style={{ background: d.color }} />
              {d.label}
            </span>
          ))}
          {kinds.map((k) => (
            <span key={k} className="flex items-center gap-1">
              <span className="flex h-4 w-4 items-center justify-center rounded-full text-[9px] text-white" style={{ background: kindOf(k).color }}>
                {kindOf(k).icon}
              </span>
              {kindOf(k).label}
            </span>
          ))}
        </div>
      </section>

      {byTeam.map(({ team, stations }) => (
        <section key={team.key} className="a3-page mt-4 rounded-[var(--radius-card)] border border-bone-2 bg-white p-4 text-ink print:mt-0">
          <Head />
          <h2 className="mt-3 flex items-center gap-2 text-xl font-bold">
            <span className="inline-block h-4 w-4 rounded" style={{ background: team.color }} />
            {team.name} <span className="text-base font-medium">· {stations.length} จุด</span>
          </h2>
          <table className="mt-2 w-full text-sm">
            <thead>
              <tr className="border-b border-ink text-left">
                <th className="py-1.5 pr-2">รหัส</th>
                <th className="py-1.5 pr-2">จุด</th>
                <th className="py-1.5 pr-2">กม.</th>
                <th className="py-1.5 pr-2">เวลา</th>
                <th className="py-1.5 pr-2">คน</th>
                <th className="py-1.5 pr-2">ทีมงาน</th>
                {sign ? <th className="w-40 py-1.5">ลงชื่อ</th> : null}
              </tr>
            </thead>
            <tbody>
              {stations.map((s) => (
                <tr key={s.id} className="border-b border-bone-2 align-top">
                  <td className="py-1.5 pr-2 font-bold">{s.code}</td>
                  <td className="py-1.5 pr-2">
                    {kindOf(s.kind).icon} {s.name}
                    {s.note ? <div className="text-xs text-smoke">{s.note}</div> : null}
                  </td>
                  <td className="py-1.5 pr-2 tabular-nums">{s.kmMark ?? ""}</td>
                  <td className="py-1.5 pr-2 tabular-nums">{s.shiftStart ? `${s.shiftStart}–${s.shiftEnd ?? ""}` : ""}</td>
                  <td className="py-1.5 pr-2 tabular-nums">
                    {s.people.length}/{s.needCount ?? 0}
                  </td>
                  <td className="py-1.5 pr-2">
                    {s.people.map((p) => `${p.rank ? `${p.rank} ` : ""}${p.name}${p.role === "lead" ? " (หน.)" : ""}`).join(", ")}
                  </td>
                  {sign ? <td className="py-1.5" /> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
