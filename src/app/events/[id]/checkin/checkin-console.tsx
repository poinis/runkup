"use client";

import { useEffect, useRef, useState } from "react";
import { ErrorBox, Input } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";

const m = getMessages();

type Row = {
  id: number;
  status: string;
  bibNumber: string | null;
  checkedInAt: string | null;
  kitReceivedAt: string | null;
  shirtSize: string | null;
  distance: { label: string } | null;
  runner?: { nickname: string; handle: string; fullName: string; runnerId: string };
};

type BarcodeDetectorLike = { detect(source: ImageBitmapSource): Promise<{ rawValue: string }[]> };
declare global {
  interface Window {
    BarcodeDetector?: new (opts?: { formats: string[] }) => BarcodeDetectorLike;
  }
}

// คอนโซลเช็กอิน: ค้นหา (debounce) / สแกน QR ด้วยกล้อง (BarcodeDetector) / วางข้อความ QR
export function CheckinConsole({ eventId }: { eventId: number }) {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // ค้นหาเมื่อพิมพ์ (หน่วง 300ms)
  useEffect(() => {
    if (!q.trim()) return setRows([]);
    const t = setTimeout(async () => {
      try {
        const res = await clientApi<{ registrations: Row[] }>("GET", `/api/v1/events/${eventId}/registrations?status=confirmed&q=${encodeURIComponent(q.trim())}`);
        setRows(res.registrations);
      } catch (err) {
        setError(err instanceof ClientApiError ? err.message : m.errors.generic);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q, eventId]);

  async function resolveQr(qr: string) {
    setError(null);
    try {
      const res = await clientApi<{ registration: Row }>("POST", `/api/v1/events/${eventId}/scan`, { qr });
      setRows([res.registration]);
      setQ("");
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    }
  }

  async function act(id: number, action: "kit" | "checkin") {
    setBusy(id);
    setError(null);
    try {
      const res = await clientApi<{ registration: Row }>("POST", `/api/v1/registrations/${id}/${action}`, {});
      setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...res.registration, runner: r.runner, distance: r.distance } : r)));
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setBusy(null);
    }
  }

  async function startScan() {
    if (!window.BarcodeDetector || !navigator.mediaDevices?.getUserMedia) return setError(m.staff.scanUnsupported);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream;
      setScanning(true);
      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play();
      const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
      const loop = async () => {
        if (!streamRef.current) return;
        try {
          const codes = await detector.detect(video);
          const hit = codes.find((c) => c.rawValue.startsWith("RK1."));
          if (hit) {
            stopScan();
            await resolveQr(hit.rawValue);
            return;
          }
        } catch {
          /* เฟรมยังไม่พร้อม */
        }
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    } catch {
      setError(m.checkin.gpsError.replace("ตำแหน่ง", "กล้อง"));
    }
  }
  function stopScan() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setScanning(false);
  }
  useEffect(() => () => stopScan(), []);

  return (
    <div className="space-y-4">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={m.staff.search} autoFocus className="text-lg" />
      <div className="flex gap-2">
        {!scanning ? (
          <button onClick={startScan} className="flex-1 rounded-lg bg-ink px-4 py-3 font-semibold text-bone">
            📷 {m.staff.scan}
          </button>
        ) : (
          <button onClick={stopScan} className="flex-1 rounded-lg border-2 border-ink px-4 py-3 font-semibold">
            {m.staff.stopScan}
          </button>
        )}
      </div>
      <video ref={videoRef} className={`w-full rounded-lg bg-black ${scanning ? "" : "hidden"}`} muted playsInline />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const v = new FormData(e.currentTarget).get("qr");
          if (v) resolveQr(String(v));
          e.currentTarget.reset();
        }}
        className="flex gap-2"
      >
        <Input name="qr" placeholder={m.staff.manualQr} className="text-sm" />
      </form>
      <ErrorBox message={error} />

      {q.trim() && rows.length === 0 ? <p className="text-center text-sm text-smoke">{m.staff.noResult}</p> : null}
      <div className="space-y-3">
        {rows.map((r) => (
          <div key={r.id} className="rounded-[var(--radius-card)] border-2 border-ink bg-surface p-4">
            <div className="flex items-start justify-between">
              <div>
                <div className="font-display text-3xl font-bold leading-none">{r.bibNumber ?? "-"}</div>
                <div className="mt-1 font-semibold">
                  {r.runner?.nickname} <span className="font-normal text-smoke">@{r.runner?.handle}</span>
                </div>
                <div className="text-sm text-smoke">
                  {r.runner?.fullName} · {r.runner?.runnerId}
                </div>
                <div className="mt-1 text-sm">
                  {r.distance?.label}
                  {r.shirtSize && r.shirtSize !== "none" ? ` · ${m.shirt.yourSize} ${r.shirtSize}` : ""}
                </div>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                onClick={() => act(r.id, "kit")}
                disabled={busy === r.id || Boolean(r.kitReceivedAt)}
                className={`rounded-lg px-3 py-3 font-semibold ${r.kitReceivedAt ? "bg-track-soft text-track-2" : "bg-bib text-ink"} disabled:opacity-80`}
              >
                {r.kitReceivedAt ? `✓ ${m.ebib.kitReceived}` : m.staff.kit}
              </button>
              <button
                onClick={() => act(r.id, "checkin")}
                disabled={busy === r.id || Boolean(r.checkedInAt)}
                className={`rounded-lg px-3 py-3 font-semibold ${r.checkedInAt ? "bg-track-soft text-track-2" : "bg-track text-primary-fg"} disabled:opacity-80`}
              >
                {r.checkedInAt ? `✓ ${m.ebib.checkedIn}` : m.staff.checkin}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
