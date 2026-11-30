"use client";

import { useEffect, useRef } from "react";

// แผนที่ Leaflet (โหลดจาก cdnjs ตอน mount) แสดงเส้นทาง + จุดนัด; โหมด edit ให้คลิกเพิ่มจุด
type LeafletMap = { remove(): void; fitBounds(b: unknown, o?: unknown): void; setView(c: [number, number], z: number): void; on(ev: string, fn: (e: { latlng: { lat: number; lng: number } }) => void): void };
type Leaflet = {
  map(el: HTMLElement, opts?: unknown): LeafletMap;
  tileLayer(url: string, opts?: unknown): { addTo(m: LeafletMap): void };
  polyline(latlngs: [number, number][], opts?: unknown): { addTo(m: LeafletMap): unknown; getBounds(): unknown };
  marker(latlng: [number, number], opts?: { title?: string; alt?: string; keyboard?: boolean }): { addTo(m: LeafletMap): unknown };
  circleMarker(latlng: [number, number], opts?: unknown): { addTo(m: LeafletMap): unknown };
};
declare global {
  interface Window {
    L?: Leaflet;
  }
}

const LEAFLET_JS = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js";
const LEAFLET_CSS = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css";

function loadLeaflet(): Promise<Leaflet> {
  if (window.L) return Promise.resolve(window.L);
  return new Promise((resolve, reject) => {
    if (!document.querySelector(`link[href="${LEAFLET_CSS}"]`)) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = LEAFLET_CSS;
      document.head.appendChild(link);
    }
    const s = document.createElement("script");
    s.src = LEAFLET_JS;
    s.onload = () => (window.L ? resolve(window.L) : reject(new Error("leaflet failed")));
    s.onerror = () => reject(new Error("leaflet failed"));
    document.head.appendChild(s);
  });
}

type Props = {
  coordinates: [number, number][]; // [lng, lat]
  color?: string;
  markers?: boolean;
  pin?: { lat: number; lng: number } | null;
  editable?: boolean;
  onAddPoint?: (lngLat: [number, number]) => void;
  className?: string;
};

export function RouteMap({ coordinates, pin, editable = false, onAddPoint, className = "", color = "#ff6a13", markers = true }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const onAddRef = useRef(onAddPoint);
  onAddRef.current = onAddPoint;

  useEffect(() => {
    let cancelled = false;
    loadLeaflet().then((L) => {
      if (cancelled || !ref.current) return;
      mapRef.current?.remove();
      const map = L.map(ref.current, { zoomControl: true, attributionControl: false });
      mapRef.current = map;
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 }).addTo(map);
      const latlngs = coordinates.map(([lng, lat]) => [lat, lng] as [number, number]);
      if (latlngs.length >= 2) {
        const line = L.polyline(latlngs, { color, weight: 5, opacity: 0.9 });
        line.addTo(map);
        map.fitBounds(line.getBounds(), { padding: [24, 24] });
      } else if (latlngs.length === 1) {
        map.setView(latlngs[0], 15);
      } else if (pin) {
        map.setView([pin.lat, pin.lng], 15);
      } else {
        map.setView([13.7563, 100.5018], 11);
      }
      if (markers) latlngs.forEach((p, i) => L.circleMarker(p, { radius: i === 0 ? 6 : 3, color: i === 0 ? "#8cf53b" : color, fillOpacity: 1 }).addTo(map));
      else if (latlngs.length) {
        L.circleMarker(latlngs[0], { radius: 6, color: "#0a1130", fillColor: "#8cf53b", fillOpacity: 1, weight: 2 }).addTo(map);
        L.circleMarker(latlngs[latlngs.length - 1], { radius: 6, color: "#0a1130", fillColor: color, fillOpacity: 1, weight: 2 }).addTo(map);
      }
      if (pin) L.marker([pin.lat, pin.lng], { title: "จุดนัด", alt: "จุดนัด", keyboard: false }).addTo(map);
      if (editable) map.on("click", (e) => onAddRef.current?.([Number(e.latlng.lng.toFixed(6)), Number(e.latlng.lat.toFixed(6))]));
    });
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [coordinates, pin, editable, color, markers]);

  return <div ref={ref} className={`isolate h-72 w-full rounded-[var(--radius-card)] border border-bone-2 bg-bone-2 ${editable ? "cursor-crosshair" : ""} ${className}`} />;
}
