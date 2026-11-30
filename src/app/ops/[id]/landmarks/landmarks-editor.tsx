"use client";

import Link from "next/link";
import * as maplibregl from "maplibre-gl";
import { type Map as MlMap, type Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { createOpsMap, drawRoutes, fitToCoords, type MapRoute } from "@/components/ops/ops-map";
import { landmarkPin, type Lm } from "@/components/ops/present";
import type { LngLat } from "@/lib/ops-geo";

type Landmark = Lm & { sort: number };
const ICONS = ["📍", "🛕", "⛪", "🕌", "🌉", "🏛", "🏰", "🗼", "🌳", "⛰", "🌊", "🏟", "🎓", "🏥", "🚉", "📸"];
const COLORS = ["#7c3aed", "#db2777", "#0284c7", "#16a34a", "#ea580c", "#0a1130"];

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const j = (await res.json().catch(() => null)) as { data?: T; error?: { message: string } } | null;
  if (!res.ok || !j?.data) throw new Error(j?.error?.message ?? "ไม่สำเร็จ");
  return j.data;
}

// แลนด์มาร์กบนเส้นทาง: ปักบนแผนที่ ลากย้าย ใส่รูป/เครดิต และตั้งเวลาหยุดโชว์ตอนเล่นเส้นทาง
export function LandmarksEditor({ eventId, canEdit, initial, routes, stations }: { eventId: number; canEdit: boolean; initial: Landmark[]; routes: MapRoute[]; stations: LngLat[] }) {
  const base = `/api/v1/ops/events/${eventId}/landmarks`;
  const [list, setList] = useState(initial);
  const [sel, setSel] = useState<number | null>(null);
  const [placing, setPlacing] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const markers = useRef(new Map<number, Marker>());
  const placingRef = useRef(false);
  const [ready, setReady] = useState(false);
  placingRef.current = placing;
  const say = (kind: "ok" | "err", text: string) => {
    setMsg({ kind, text });
    window.setTimeout(() => setMsg((m) => (m?.text === text ? null : m)), 4000);
  };
  const upsert = (l: Landmark) => setList((xs) => (xs.some((x) => x.id === l.id) ? xs.map((x) => (x.id === l.id ? l : x)) : [...xs, l]));

  useEffect(() => {
    if (!box.current) return;
    const all = [...routes.flatMap((r) => r.coords), ...stations, ...initial.map((l) => [l.lng, l.lat] as LngLat)];
    const { map, destroy } = createOpsMap(box.current, all[0] ?? [100.5018, 13.7563], (m) => {
      drawRoutes(m, routes, 0, true);
      if (all.length) fitToCoords(m, all);
      setReady(true);
    });
    map.on("click", async (e) => {
      if (!placingRef.current) return;
      setPlacing(false);
      try {
        const r = await call<{ landmark: Landmark }>("POST", base, { name: "แลนด์มาร์กใหม่", lng: e.lngLat.lng, lat: e.lngLat.lat });
        upsert(r.landmark);
        setSel(r.landmark.id);
      } catch (er) {
        say("err", er instanceof Error ? er.message : "ไม่สำเร็จ");
      }
    });
    mapRef.current = map;
    return () => {
      destroy();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    map.getCanvas().style.cursor = placing ? "crosshair" : "";
  }, [placing, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    markers.current.forEach((m) => m.remove());
    markers.current.clear();
    for (const l of list) {
      const el = landmarkPin(l, l.id === sel);
      el.style.cursor = canEdit ? "grab" : "pointer";
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        setSel(l.id);
      });
      const mk = new maplibregl.Marker({ element: el, anchor: "bottom", draggable: canEdit }).setLngLat([l.lng, l.lat]).addTo(map);
      mk.on("dragend", async () => {
        const p = mk.getLngLat();
        try {
          upsert((await call<{ landmark: Landmark }>("PATCH", `${base}/${l.id}`, { lng: p.lng, lat: p.lat })).landmark);
          say("ok", `ย้าย ${l.name} แล้ว`);
        } catch (er) {
          mk.setLngLat([l.lng, l.lat]);
          say("err", er instanceof Error ? er.message : "ไม่สำเร็จ");
        }
      });
      markers.current.set(l.id, mk);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, list, sel]);

  const cur = list.find((l) => l.id === sel) ?? null;
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div className="relative h-[60vh] min-h-[380px] overflow-hidden rounded-[var(--radius-card)] border border-bone-2">
        <div ref={box} className="h-full w-full" />
        {placing ? <div className="pointer-events-none absolute inset-x-0 top-3 mx-auto w-fit rounded-full bg-navy px-4 py-2 text-sm font-semibold text-[#f3f2ec]">แตะบนแผนที่ตรงที่ตั้งแลนด์มาร์ก</div> : null}
      </div>
      <div className="space-y-3">
        <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">แลนด์มาร์ก {list.length ? <span className="text-sm font-medium text-smoke">{list.length} แห่ง</span> : null}</h2>
            {canEdit ? (
              <button type="button" onClick={() => setPlacing((x) => !x)} aria-pressed={placing} className={`h-9 rounded-full px-3 text-sm font-semibold ${placing ? "bg-lime text-navy" : "bg-navy text-[#f3f2ec]"}`}>
                {placing ? "ยกเลิกปัก" : "+ ปักแลนด์มาร์ก"}
              </button>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-ink-2">สถานที่ที่นักวิ่งผ่าน เช่น วัด สะพาน มหาวิทยาลัย จุดชมวิว แสดงในหน้านำเสนอและลิงก์สาธารณะ ตอนเล่นเส้นทางจะหยุดโชว์ตามเวลาที่ตั้ง</p>
          {msg ? (
            <p role={msg.kind === "err" ? "alert" : "status"} className={`mt-2 text-sm ${msg.kind === "err" ? "text-danger" : "text-track"}`}>
              {msg.text}
            </p>
          ) : null}
          {list.length ? (
            <ul className="mt-2 space-y-1">
              {list.map((l) => (
                <li key={l.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSel(l.id);
                      mapRef.current?.easeTo({ center: [l.lng, l.lat], zoom: Math.max(mapRef.current.getZoom(), 15.5) });
                    }}
                    aria-pressed={sel === l.id}
                    className={`flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-sm ${sel === l.id ? "bg-lime-soft" : "hover:bg-surface-2"}`}
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white" style={{ background: l.color }} aria-hidden="true">
                      {l.icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{l.name}</span>
                      <span className="block truncate text-xs text-smoke">
                        {l.subtitle ? `${l.subtitle} · ` : ""}
                        {l.play ? `หยุดโชว์ ${l.hold} วิ` : "ไม่หยุดตอนเล่นเส้นทาง"}
                        {l.photoUrl ? " · มีรูป" : ""}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-smoke">ยังไม่มีแลนด์มาร์ก</p>
          )}
          <Link href={`/ops/${eventId}/present`} className="mt-3 inline-block text-sm font-semibold underline">
            ดูในหน้านำเสนอ
          </Link>
        </section>
        {cur ? (
          <Editor
            key={cur.id}
            l={cur}
            base={base}
            canEdit={canEdit}
            onSaved={(l) => {
              upsert(l);
              say("ok", "บันทึกแล้ว");
            }}
            onDeleted={() => {
              setList((xs) => xs.filter((x) => x.id !== cur.id));
              setSel(null);
              say("ok", "ลบแล้ว");
            }}
            onError={(t) => say("err", t)}
          />
        ) : null}
      </div>
    </div>
  );
}

function Editor({ l, base, canEdit, onSaved, onDeleted, onError }: { l: Landmark; base: string; canEdit: boolean; onSaved: (l: Landmark) => void; onDeleted: () => void; onError: (t: string) => void }) {
  const [icon, setIcon] = useState(l.icon);
  const [color, setColor] = useState(l.color);
  const [play, setPlay] = useState(l.play);
  const [busy, setBusy] = useState(false);
  async function photo(file: File | null) {
    setBusy(true);
    try {
      if (file) {
        const fd = new FormData();
        fd.append("photo", file);
        const r = await fetch(`${base}/${l.id}/photo`, { method: "POST", body: fd });
        const j = await r.json();
        if (!r.ok) throw new Error(j?.error?.message ?? "อัปโหลดไม่สำเร็จ");
        onSaved(j.data.landmark);
      } else onSaved((await call<{ landmark: Landmark }>("DELETE", `${base}/${l.id}/photo`)).landmark);
    } catch (e) {
      onError(e instanceof Error ? e.message : "ไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="space-y-2 rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const str = (k: string) => String(f.get(k) ?? "").trim();
        setBusy(true);
        try {
          onSaved(
            (
              await call<{ landmark: Landmark }>("PATCH", `${base}/${l.id}`, {
                name: str("name"),
                subtitle: str("subtitle") || null,
                detail: str("detail") || null,
                credit: str("credit") || null,
                creditUrl: str("creditUrl") || null,
                hold: Number(f.get("hold")) || 6,
                play,
                icon,
                color,
              })
            ).landmark,
          );
        } catch (er) {
          onError(er instanceof Error ? er.message : "ไม่สำเร็จ");
        } finally {
          setBusy(false);
        }
      }}
    >
      <fieldset disabled={!canEdit} className="space-y-2">
        <label className="block text-sm font-semibold">
          ชื่อ
          <input name="name" required maxLength={80} defaultValue={l.name} className="mt-1 h-10 w-full rounded-lg border border-bone-2 bg-surface px-2 font-normal" />
        </label>
        <label className="block text-sm font-semibold">
          คำโปรย
          <input name="subtitle" maxLength={120} defaultValue={l.subtitle ?? ""} placeholder="เช่น สร้างสมัยรัชกาลที่ 3" className="mt-1 h-10 w-full rounded-lg border border-bone-2 bg-surface px-2 font-normal" />
        </label>
        <label className="block text-sm font-semibold">
          รายละเอียด
          <textarea name="detail" maxLength={2000} rows={3} defaultValue={l.detail ?? ""} className="mt-1 w-full rounded-lg border border-bone-2 bg-surface p-2 font-normal" />
        </label>
        <div>
          <span className="text-sm font-semibold">ไอคอน</span>
          <div className="mt-1 flex flex-wrap gap-1" role="group" aria-label="ไอคอน">
            {ICONS.map((i) => (
              <button key={i} type="button" onClick={() => setIcon(i)} aria-pressed={icon === i} className={`h-9 w-9 rounded-lg text-lg ${icon === i ? "bg-lime-soft ring-2 ring-track" : "bg-surface-2"}`}>
                {i}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="text-sm font-semibold">สี</span>
          <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="สี">
            {COLORS.map((c) => (
              <button key={c} type="button" onClick={() => setColor(c)} aria-pressed={color === c} aria-label={c} className={`h-8 w-8 rounded-full ${color === c ? "ring-2 ring-ink ring-offset-2" : ""}`} style={{ background: c }} />
            ))}
          </div>
        </div>
        <div className="rounded-xl bg-surface-2 p-3">
          <span className="text-sm font-semibold">รูป</span>
          {l.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={l.photoUrl} alt="" className="mt-1 max-h-40 w-full rounded-lg object-cover" />
          ) : null}
          <div className="mt-1 flex flex-wrap gap-2">
            <label className="inline-flex h-9 cursor-pointer items-center rounded-full border border-bone-2 bg-surface px-3 text-sm font-semibold focus-within:ring-2 focus-within:ring-track">
              {l.photoUrl ? "เปลี่ยนรูป" : "ใส่รูป"}
              <input type="file" accept="image/*" className="sr-only" disabled={busy || !canEdit} onChange={(e) => e.target.files?.[0] && photo(e.target.files[0])} />
            </label>
            {l.photoUrl ? (
              <button type="button" disabled={busy} onClick={() => photo(null)} className="h-9 rounded-full border border-bone-2 bg-surface px-3 text-sm font-semibold">
                ลบรูป
              </button>
            ) : null}
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <label className="text-xs font-semibold">
              เครดิตภาพ
              <input name="credit" maxLength={160} defaultValue={l.credit ?? ""} placeholder="เช่น Wikimedia / ชื่อช่างภาพ" className="mt-1 h-9 w-full rounded-lg border border-bone-2 bg-surface px-2 text-sm font-normal" />
            </label>
            <label className="text-xs font-semibold">
              ลิงก์เครดิต
              <input name="creditUrl" type="url" maxLength={300} defaultValue={l.creditUrl ?? ""} placeholder="https://…" className="mt-1 h-9 w-full rounded-lg border border-bone-2 bg-surface px-2 text-sm font-normal" />
            </label>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={play} onChange={(e) => setPlay(e.target.checked)} className="h-4 w-4 accent-track" />
          หยุดโชว์ตอนเล่นเส้นทาง
        </label>
        {play ? (
          <label className="flex items-center gap-2 text-sm">
            หยุด
            <input name="hold" type="number" min={2} max={60} defaultValue={l.hold} className="h-9 w-20 rounded-lg border border-bone-2 bg-surface px-2 text-right" />
            วินาที
          </label>
        ) : (
          <input type="hidden" name="hold" value={l.hold} />
        )}
      </fieldset>
      {canEdit ? (
        <div className="flex flex-wrap gap-2 pt-1">
          <button type="submit" disabled={busy} className="h-10 rounded-full bg-navy px-5 text-sm font-semibold text-[#f3f2ec]">
            บันทึก
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (!confirm(`ลบแลนด์มาร์ก "${l.name}"?`)) return;
              try {
                await call("DELETE", `${base}/${l.id}`);
                onDeleted();
              } catch (e) {
                onError(e instanceof Error ? e.message : "ไม่สำเร็จ");
              }
            }}
            className="h-10 rounded-full border border-bone-2 px-4 text-sm font-semibold text-danger"
          >
            ลบ
          </button>
        </div>
      ) : null}
    </form>
  );
}
