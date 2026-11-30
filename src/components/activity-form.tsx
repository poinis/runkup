"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button, ErrorBox, Field, Input, Textarea } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";
import { toLocalInput, fromLocalInput } from "@/lib/format";

const m = getMessages();

type Mode = "file" | "manual";

// ฟอร์มบันทึกการซ้อม: อัปโหลดไฟล์นาฬิกา (บันทึกทันทีแล้วไปหน้ารายละเอียดเพื่อแก้ชื่อ) หรือกรอกเอง
export function ActivityForm({ shared }: { shared?: "file" | "missing" }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<Mode>("file");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pub, setPub] = useState(true);

  const [title, setTitle] = useState("");
  const [startedAt, setStartedAt] = useState(() => toLocalInput(new Date()));
  const [km, setKm] = useState("");
  const [time, setTime] = useState("");
  const [note, setNote] = useState("");

  async function uploadFile(file: File) {
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("visibility", pub ? "public" : "private");
      const res = await fetch("/api/v1/me/activities", { method: "POST", body: fd });
      const json = (await res.json()) as { data?: { activity: { id: number } }; error?: { message: string } };
      if (!res.ok || !json.data) throw new Error(json.error?.message ?? m.errors.generic);
      router.push(`/activities/${json.data.activity.id}?new=1`);
    } catch (err) {
      setError(err instanceof Error ? err.message : m.errors.generic);
      setBusy(false);
    }
  }

  // ไฟล์ที่แชร์มาจากแอปอื่น (service worker เก็บไว้ใน Cache "rk-share") → อัปโหลดให้ทันที
  const sharedHandled = useRef(false);
  useEffect(() => {
    if (!shared || sharedHandled.current) return;
    sharedHandled.current = true; // กันอัปโหลดซ้ำ (React รัน effect 2 รอบใน dev / remount)
    if (shared === "missing") {
      setError("ไม่พบไฟล์ที่แชร์มา ลองแชร์ใหม่อีกครั้ง หรือเลือกไฟล์จากเครื่อง");
      return;
    }
    (async () => {
      try {
        const cache = await caches.open("rk-share");
        const res = await cache.match("/__shared/file");
        if (!res) {
          setError("ไม่พบไฟล์ที่แชร์มา ลองแชร์ใหม่อีกครั้ง หรือเลือกไฟล์จากเครื่อง");
          return;
        }
        await cache.delete("/__shared/file"); // ลบก่อนอัปโหลด: แท็บอื่น/รอบซ้ำจะไม่เจอไฟล์เดิม
        const name = decodeURIComponent(res.headers.get("x-file-name") ?? "shared.gpx");
        const blob = await res.blob();
        await uploadFile(new File([blob], name, { type: blob.type }));
      } catch {
        setError("อ่านไฟล์ที่แชร์มาไม่ได้ ลองเลือกไฟล์จากเครื่องแทน");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shared]);

  function parseTime(s: string): number | null {
    const parts = s.trim().split(":").map(Number);
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return null;
  }

  async function submitManual(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const sec = parseTime(time);
      if (sec === null) throw new Error("เวลาต้องเป็น ชม:นาที:วินาที เช่น 0:46:12");
      const res = await clientApi<{ activity: { id: number } }>("POST", "/api/v1/me/activities", {
        title: title.trim() || "วิ่ง",
        startedAt: fromLocalInput(startedAt),
        distanceM: Math.round(Number(km) * 1000),
        movingTimeSec: sec,
        note: note.trim() || null,
        visibility: pub ? "public" : "private",
      });
      router.push(`/activities/${res.activity.id}`);
    } catch (err) {
      setError(err instanceof ClientApiError || err instanceof Error ? err.message : m.errors.generic);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* เลือกวิธี */}
      <div className="grid gap-2">
        <button
          type="button"
          onClick={() => setMode("file")}
          className={`flex items-center gap-3 rounded-[var(--radius-card)] border p-4 text-left ${mode === "file" ? "border-lime bg-lime-soft" : "border-bone-2 bg-surface"}`}
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-lime text-navy">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <path d="M12 16V4M7 9l5-5 5 5M4 20h16" />
            </svg>
          </span>
          <span>
            <span className="block font-bold">{m.activities.fromFile}</span>
            <span className="block text-xs text-smoke">{m.activities.fromFileHint}</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMode("manual")}
          className={`flex items-center gap-3 rounded-[var(--radius-card)] border p-4 text-left ${mode === "manual" ? "border-lime bg-lime-soft" : "border-bone-2 bg-surface"}`}
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-ink">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <path d="M4 20h4l10-10-4-4L4 16v4zM13 7l4 4" />
            </svg>
          </span>
          <span>
            <span className="block font-bold">{m.activities.manual}</span>
            <span className="block text-xs text-smoke">{m.activities.manualHint}</span>
          </span>
        </button>
      </div>

      <a href="/api/v1/auth/strava/start?next=/me/activities" className="flex items-center gap-3 rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4 text-left">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#fc4c02] text-white" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
            <path d="M15.4 17.6l-2.3-4.5h-3.4l5.7 11.3 5.7-11.3h-3.4zM10.2 0L2 16.2h4.8l3.4-6.8 3.4 6.8h4.8z" />
          </svg>
        </span>
        <span>
          <span className="block font-bold">{m.strava.notLinked}</span>
          <span className="block text-xs text-smoke">{m.strava.hint}</span>
        </span>
      </a>

      <label className="flex items-center justify-between gap-3 rounded-[var(--radius-card)] border border-bone-2 bg-surface px-4 py-3">
        <span>
          <span className="block text-sm font-semibold">{m.activities.visibility}</span>
          <span className="block text-xs text-smoke">{m.activities.visibilityHint}</span>
        </span>
        <input type="checkbox" checked={pub} onChange={(e) => setPub(e.target.checked)} className="h-6 w-6 accent-[#8cf53b]" />
      </label>

      <ErrorBox message={error} />

      {mode === "file" ? (
        <div className="space-y-3">
          <input
            ref={fileRef}
            type="file"
            accept=".gpx,.tcx,.fit,application/gpx+xml,application/octet-stream"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) uploadFile(f);
              e.target.value = "";
            }}
          />
          <Button type="button" onClick={() => fileRef.current?.click()} loading={busy} className="w-full">
            {busy ? m.activities.reading : m.activities.chooseFile}
          </Button>
          <p className="text-xs leading-relaxed text-smoke">{m.activities.notPb}</p>
        </div>
      ) : (
        <form onSubmit={submitManual} className="space-y-3">
          <Field label={m.activities.titleField}>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="วิ่งเช้า สวนลุม" maxLength={120} />
          </Field>
          <Field label={m.activities.startedAt}>
            <Input type="datetime-local" value={startedAt} onChange={(e) => setStartedAt(e.target.value)} required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={m.activities.distanceKm}>
              <Input type="number" step="any" min="0.1" max="300" value={km} onChange={(e) => setKm(e.target.value)} required inputMode="decimal" />
            </Field>
            <Field label={m.activities.movingTime}>
              <Input value={time} onChange={(e) => setTime(e.target.value)} placeholder="0:46:12" required inputMode="numeric" />
            </Field>
          </div>
          <Field label={m.activities.note}>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} />
          </Field>
          <p className="text-xs leading-relaxed text-smoke">{m.activities.notPb}</p>
          <Button type="submit" loading={busy} className="w-full">
            {m.activities.save}
          </Button>
        </form>
      )}
    </div>
  );
}
