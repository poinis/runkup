"use client";

import type { Map as MlMap } from "maplibre-gl";
import { isLoop, kmMarks, type LngLat } from "@/lib/ops-geo";

// เอฟเฟกต์เส้นทางบน MapLibre (ยกจาก RunOps routefx.js): ลูกศรทิศ + เส้นประ + ป้าย START/FINISH + ป้ายกิโล
// ใช้หลังสร้าง source `source` ที่ feature มี properties { color, active }

function arrowImage(size = 36): ImageData {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const s = size / 36;
  g.translate(size / 2, size / 2);
  g.beginPath();
  g.moveTo(-8 * s, -10 * s);
  g.lineTo(10 * s, 0);
  g.lineTo(-8 * s, 10 * s);
  g.lineTo(-3 * s, 0);
  g.closePath();
  g.fillStyle = "#ffffff";
  g.fill();
  g.lineWidth = 2.2 * s;
  g.strokeStyle = "rgba(10,17,48,.75)";
  g.lineJoin = "round";
  g.stroke();
  return g.getImageData(0, 0, size, size);
}

function pinImage(text: string, bg: string, size = 64): ImageData {
  const c = document.createElement("canvas");
  c.width = size * 2;
  c.height = size;
  const g = c.getContext("2d")!;
  g.font = `bold ${size * 0.34}px Kanit, system-ui, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  const w = Math.min(size * 2 - 4, g.measureText(text).width + size * 0.5);
  const h = size * 0.56;
  const x = size - w / 2;
  const y = (size - h) / 2 - size * 0.08;
  g.beginPath();
  g.roundRect(x, y, w, h, h / 2);
  g.fillStyle = bg;
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = "#fff";
  g.stroke();
  g.fillStyle = "#fff";
  g.fillText(text, size, y + h / 2);
  g.beginPath();
  g.moveTo(size - 7, y + h - 1);
  g.lineTo(size + 7, y + h - 1);
  g.lineTo(size, y + h + 9);
  g.closePath();
  g.fillStyle = bg;
  g.fill();
  return g.getImageData(0, 0, size * 2, size);
}

export function installRouteFx(map: MlMap, source = "routes"): () => void {
  if (!map.hasImage("route-arrow")) map.addImage("route-arrow", arrowImage(36), { pixelRatio: 2 });
  if (!map.hasImage("pin-start")) map.addImage("pin-start", pinImage("START", "#16a34a"), { pixelRatio: 2 });
  if (!map.hasImage("pin-finish")) map.addImage("pin-finish", pinImage("FINISH", "#dc2626"), { pixelRatio: 2 });
  if (!map.hasImage("pin-startfinish")) map.addImage("pin-startfinish", pinImage("START · FINISH", "#0a1130"), { pixelRatio: 2 });
  if (!map.getLayer("routes-flow"))
    map.addLayer({
      id: "routes-flow",
      type: "line",
      source,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#ffffff", "line-width": ["case", ["boolean", ["get", "active"], true], 2.2, 1.4], "line-opacity": ["case", ["boolean", ["get", "active"], true], 0.95, 0.5], "line-dasharray": [0, 4, 3] },
    });
  if (!map.getLayer("routes-arrows"))
    map.addLayer({
      id: "routes-arrows",
      type: "symbol",
      source,
      layout: { "symbol-placement": "line", "symbol-spacing": 90, "icon-image": "route-arrow", "icon-size": ["interpolate", ["linear"], ["zoom"], 12, 0.6, 15, 0.9, 18, 1.1], "icon-rotation-alignment": "map", "icon-allow-overlap": true, "icon-ignore-placement": true },
      paint: { "icon-opacity": ["case", ["boolean", ["get", "active"], true], 1, 0.35] },
    });
  if (!map.getSource("route-marks")) map.addSource("route-marks", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  if (!map.getLayer("route-km"))
    map.addLayer({ id: "route-km", type: "circle", source: "route-marks", filter: ["==", ["get", "kind"], "km"], paint: { "circle-radius": 10, "circle-color": ["get", "color"], "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });
  if (!map.getLayer("route-km-label"))
    map.addLayer({
      id: "route-km-label",
      type: "symbol",
      source: "route-marks",
      filter: ["==", ["get", "kind"], "km"],
      layout: { "text-field": ["get", "label"], "text-size": 10, "text-font": ["Noto Sans Bold"], "text-allow-overlap": true },
      paint: { "text-color": "#fff" },
    });
  if (!map.getLayer("route-pins"))
    map.addLayer({ id: "route-pins", type: "symbol", source: "route-marks", filter: ["==", ["get", "kind"], "pin"], layout: { "icon-image": ["get", "icon"], "icon-size": 0.75, "icon-anchor": "bottom", "icon-allow-overlap": true, "icon-ignore-placement": true } });

  // maplibre-gl v5+: เปลี่ยน line-dasharray = สร้าง bucket ของ source ใหม่ทุกครั้ง → เคยทำเส้นทางไม่ขึ้นเลยตอนกล้องเอียง/เคลื่อน (หน้านำเสนอ)
  // จึงไม่ทำเส้นประไหลแล้ว ใช้ลูกศรบอกทิศอย่างเดียว
  return () => {};
}

export function routeMarks(coords: LngLat[], color: string, withKm = true): GeoJSON.Feature[] {
  const out: GeoJSON.Feature[] = [];
  if (coords.length < 2) return out;
  if (withKm) for (const k of kmMarks(coords)) out.push({ type: "Feature", properties: { kind: "km", label: String(k.km), color }, geometry: { type: "Point", coordinates: k.at } });
  if (isLoop(coords)) out.push({ type: "Feature", properties: { kind: "pin", icon: "pin-startfinish" }, geometry: { type: "Point", coordinates: coords[0] } });
  else {
    out.push({ type: "Feature", properties: { kind: "pin", icon: "pin-start" }, geometry: { type: "Point", coordinates: coords[0] } });
    out.push({ type: "Feature", properties: { kind: "pin", icon: "pin-finish" }, geometry: { type: "Point", coordinates: coords[coords.length - 1] } });
  }
  return out;
}
