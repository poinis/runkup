"use client";

import * as maplibregl from "maplibre-gl";
import { type GeoJSONSource, type Map as MlMap } from "maplibre-gl";
import { installRouteFx, routeMarks } from "./route-fx";
import type { LngLat } from "@/lib/ops-geo";

// แผนที่มาตรฐานของ Ops Room: OpenFreeMap positron + เส้นทางทุกระยะ (ระยะที่เลือกเด่น) + ป้ายกิโล/ลูกศร
export const OPS_STYLE = "https://tiles.openfreemap.org/styles/positron";

// maplibre-gl v6: worker อยู่ไฟล์แยก (scripts/copy-maplibre-worker.mjs คัดลอกไว้ใน public/vendor ตอน dev/build)
// ทุกหน้าที่สร้างแผนที่ต้อง import ไฟล์นี้ก่อน new maplibregl.Map
if (typeof window !== "undefined") maplibregl.setWorkerUrl(`/vendor/maplibre-gl-worker-${maplibregl.getVersion()}.mjs`);

export function createOpsMap(container: HTMLElement, center: LngLat, onLoad: (map: MlMap) => void): { map: MlMap; destroy: () => void } {
  const map = new maplibregl.Map({ container, style: OPS_STYLE, center, zoom: 13, attributionControl: { compact: true } });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");
  map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");
  let stopFx = () => {};
  map.on("load", () => {
    map.addSource("routes", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addLayer({ id: "routes-casing", type: "line", source: "routes", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#fff", "line-width": ["case", ["get", "active"], 8, 5], "line-opacity": ["case", ["get", "active"], 1, 0.6] } });
    map.addLayer({ id: "routes-line", type: "line", source: "routes", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": ["case", ["get", "active"], 5, 3], "line-opacity": ["case", ["get", "active"], 1, 0.45] } });
    stopFx = installRouteFx(map, "routes");
    onLoad(map);
  });
  return {
    map,
    destroy: () => {
      stopFx();
      map.remove();
    },
  };
}

export type MapRoute = { color: string; coords: LngLat[] };

export function drawRoutes(map: MlMap, routes: MapRoute[], activeIndex: number, withMarks = true) {
  (map.getSource("routes") as GeoJSONSource | undefined)?.setData({
    type: "FeatureCollection",
    features: routes
      .map((r, i) => ({ r, i }))
      .filter(({ r }) => r.coords.length > 1)
      .sort((a, b) => (a.i === activeIndex ? 1 : b.i === activeIndex ? -1 : 0))
      .map(({ r, i }) => ({ type: "Feature" as const, properties: { color: r.color, active: i === activeIndex }, geometry: { type: "LineString" as const, coordinates: r.coords } })),
  });
  const a = routes[activeIndex];
  (map.getSource("route-marks") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: withMarks && a ? routeMarks(a.coords, a.color) : [] });
}

export function fitToCoords(map: MlMap, coords: LngLat[], padding = 60) {
  if (!coords.length) return;
  const b = new maplibregl.LngLatBounds(coords[0], coords[0]);
  coords.forEach((c) => b.extend(c));
  map.fitBounds(b, { padding, maxZoom: 16, duration: 500 });
}
