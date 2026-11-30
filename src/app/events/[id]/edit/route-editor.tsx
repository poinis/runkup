"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { RouteMap } from "@/components/route-map";
import { Button, Card, ErrorBox, Input } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";
import { fmtKm } from "@/lib/format";

const m = getMessages();

type RouteDto = { coordinates: [number, number][]; distanceM: number; laps: number; totalM: number; source: string } | null;

// ตัวแก้ไข Route: คลิกบนแผนที่เพิ่มจุด / ย้อนกลับ / ล้าง / อัปโหลด GPX / กำหนดรอบ
export function RouteEditor({ eventId, route, pin }: { eventId: number; route: RouteDto; pin: { lat: number; lng: number } | null }) {
  const router = useRouter();
  const [coords, setCoords] = useState<[number, number][]>(route?.coordinates ?? []);
  const [laps, setLaps] = useState(String(route?.laps ?? 1));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const dirty = JSON.stringify(coords) !== JSON.stringify(route?.coordinates ?? []) || Number(laps) !== (route?.laps ?? 1);

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    setBusy(true);
    try {
      await fn();
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : err instanceof Error ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  async function uploadGpx(file: File) {
    const fd = new FormData();
    fd.append("gpx", file);
    fd.append("laps", laps || "1");
    await run(async () => {
      const res = await fetch(`/api/v1/events/${eventId}/route`, { method: "PUT", body: fd });
      const json = (await res.json()) as { data?: { route: RouteDto }; error?: { message: string } };
      if (!res.ok || !json.data?.route) throw new Error(json.error?.message ?? m.errors.generic);
      setCoords(json.data.route.coordinates);
    });
    if (fileRef.current) fileRef.current.value = "";
  }

  return (
    <Card>
      <h2 className="text-xl font-bold">{m.route.title}</h2>
      <p className="mb-3 text-xs text-smoke">{m.route.hint}</p>
      <RouteMap coordinates={coords} pin={pin} editable onAddPoint={(p) => setCoords((c) => [...c, p])} />
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <button type="button" onClick={() => setCoords((c) => c.slice(0, -1))} disabled={!coords.length} className="rounded-lg border border-ink/20 px-3 py-1.5 disabled:opacity-40">
          {m.route.undo}
        </button>
        <button type="button" onClick={() => setCoords([])} disabled={!coords.length} className="rounded-lg border border-ink/20 px-3 py-1.5 disabled:opacity-40">
          {m.route.clear}
        </button>
        <label className="cursor-pointer rounded-lg border border-ink/20 px-3 py-1.5">
          {m.route.uploadGpx}
          <input ref={fileRef} type="file" accept=".gpx,application/gpx+xml" className="hidden" onChange={(e) => e.target.files?.[0] && uploadGpx(e.target.files[0])} />
        </label>
        <span className="ml-auto text-smoke">
          {coords.length} {m.route.points}
        </span>
      </div>
      <div className="mt-3 flex items-end gap-3">
        <div className="w-28">
          <label className="mb-1 block text-xs font-medium text-ink-2">{m.route.laps}</label>
          <Input type="number" min={1} max={500} value={laps} onChange={(e) => setLaps(e.target.value)} />
        </div>
        {route ? (
          <div className="text-sm text-smoke">
            {fmtKm(route.distanceM)} × {route.laps} = <span className="font-semibold text-ink">{fmtKm(route.totalM)}</span>
          </div>
        ) : null}
      </div>
      <ErrorBox message={error} />
      <div className="mt-3 flex gap-2">
        <Button
          loading={busy}
          disabled={coords.length < 2 || !dirty}
          onClick={() => run(() => clientApi("PUT", `/api/v1/events/${eventId}/route`, { coordinates: coords, laps: Number(laps) || 1 }))}
          className="px-4 py-2 text-sm"
        >
          {m.route.save}
        </Button>
        {route ? (
          <Button variant="danger" loading={busy} onClick={() => run(() => clientApi("DELETE", `/api/v1/events/${eventId}/route`).then(() => setCoords([])))} className="px-4 py-2 text-sm">
            {m.route.remove}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
