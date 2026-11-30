"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Button, ErrorBox, Field, Input, Textarea } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";
import type { toRecordDto } from "@/services/records";

const m = getMessages();
type RecordDto = ReturnType<typeof toRecordDto>;

// "4:25:10" หรือ "25:10" → วินาที; ว่าง → null
function parseTime(v: string): number | null {
  const t = v.trim();
  if (!t) return null;
  const parts = t.split(":").map((x) => Number(x));
  if (parts.some((x) => !Number.isFinite(x) || x < 0)) return null;
  const [a, b, c] = parts.length === 3 ? parts : parts.length === 2 ? [0, ...parts] : [0, 0, parts[0]];
  return a * 3600 + b * 60 + c;
}
function fmtTimeInput(sec: number | null): string {
  if (!sec) return "";
  const h = Math.floor(sec / 3600);
  const mm = Math.floor((sec % 3600) / 60);
  const ss = sec % 60;
  return `${h}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

// ฟอร์มเพิ่ม/แก้ Self-reported Record + จัดการรูป (เฉพาะตอนแก้)
export function RecordForm({ record }: { record?: RecordDto }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [photos, setPhotos] = useState<string[]>(record?.photoPaths ?? []);
  const fileRef = useRef<HTMLInputElement>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const f = new FormData(e.currentTarget);
    const payload = {
      eventTitle: String(f.get("eventTitle") ?? "").trim(),
      date: String(f.get("date") ?? ""),
      distanceM: Math.round(Number(f.get("distanceKm")) * 1000),
      finishTimeSec: parseTime(String(f.get("finishTime") ?? "")),
      rank: f.get("rank") ? Number(f.get("rank")) : null,
      note: String(f.get("note") ?? "").trim() || null,
    };
    try {
      if (record) {
        await clientApi("PATCH", `/api/v1/me/records/${record.id}`, payload);
        router.push("/me/records");
      } else {
        const res = await clientApi<{ record: RecordDto }>("POST", "/api/v1/me/records", payload);
        router.push(`/me/records/${res.record.id}/edit`); // ไปเพิ่มรูปต่อได้
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  async function upload(file: File) {
    if (!record) return;
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("photo", file);
      const res = await fetch(`/api/v1/me/records/${record.id}/photos`, { method: "POST", body: fd });
      const json = (await res.json()) as { data?: { record: RecordDto }; error?: { message: string } };
      if (!res.ok || !json.data) throw new Error(json.error?.message ?? m.errors.generic);
      setPhotos(json.data.record.photoPaths);
    } catch (err) {
      setError(err instanceof Error ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function removePhoto(path: string) {
    if (!record) return;
    setBusy(true);
    try {
      const res = await clientApi<{ record: RecordDto }>("DELETE", `/api/v1/me/records/${record.id}/photos`, { path });
      setPhotos(res.record.photoPaths);
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!record || !confirm(m.records.confirmDelete)) return;
    setBusy(true);
    try {
      await clientApi("DELETE", `/api/v1/me/records/${record.id}`);
      router.push("/me/records");
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <p className="rounded-lg bg-bib-soft/60 px-3 py-2 text-sm">{m.records.addHint}</p>
      <Field label={m.records.eventTitle}>
        <Input name="eventTitle" defaultValue={record?.eventTitle ?? ""} required minLength={2} maxLength={120} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={m.records.date}>
          <Input name="date" type="date" defaultValue={record?.date ?? ""} required />
        </Field>
        <Field label={m.records.distanceKm}>
          <Input name="distanceKm" type="number" step="any" min="0.1" defaultValue={record ? record.distanceM / 1000 : ""} required />
        </Field>
        <Field label={m.records.finishTime}>
          <Input name="finishTime" placeholder="เช่น 2:05:30" defaultValue={fmtTimeInput(record?.finishTimeSec ?? null)} />
        </Field>
        <Field label={m.records.rank}>
          <Input name="rank" type="number" min="1" defaultValue={record?.rank ?? ""} />
        </Field>
      </div>
      <Field label={m.records.note}>
        <Textarea name="note" rows={2} defaultValue={record?.note ?? ""} maxLength={500} />
      </Field>

      {record ? (
        <div>
          <div className="mb-2 text-sm font-medium text-ink-2">{m.records.photos}</div>
          <div className="flex flex-wrap gap-2">
            {photos.map((p) => (
              <div key={p} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p} alt="" className="h-24 w-24 rounded-lg border border-bone-2 object-cover" />
                <button
                  type="button"
                  onClick={() => removePhoto(p)}
                  className="absolute -right-1 -top-1 rounded-full bg-ink px-1.5 text-xs text-bone"
                  aria-label={m.records.removePhoto}
                >
                  ✕
                </button>
              </div>
            ))}
            {photos.length < 6 ? (
              <label className="flex h-24 w-24 cursor-pointer items-center justify-center rounded-lg border border-dashed border-ink/30 text-sm text-smoke">
                {busy ? m.records.uploading : `+ ${m.records.addPhoto}`}
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
              </label>
            ) : null}
          </div>
        </div>
      ) : null}

      <ErrorBox message={error} />
      <Button type="submit" loading={busy} className="w-full">
        {m.records.save}
      </Button>
      {record ? (
        <button type="button" onClick={remove} disabled={busy} className="w-full py-2 text-sm text-danger underline disabled:opacity-50">
          {m.records.delete}
        </button>
      ) : null}
    </form>
  );
}
