"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button, ErrorBox, Field, Input, Textarea } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";

const m = getMessages();

type Props = { id: number; title: string; note: string; visibility: "public" | "private"; photoUrls: string[]; openEditor?: boolean };

// เจ้าของ: แก้ชื่อ/บันทึก/การมองเห็น, เพิ่ม-ลบรูป, ลบการซ้อม
export function ActivityActions({ id, title: t0, note: n0, visibility: v0, photoUrls, openEditor = false }: Props) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(openEditor);
  const [title, setTitle] = useState(t0);
  const [note, setNote] = useState(n0);
  const [pub, setPub] = useState(v0 === "public");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof ClientApiError || err instanceof Error ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  const save = () =>
    run(async () => {
      await clientApi("PATCH", `/api/v1/activities/${id}`, { title: title.trim() || "วิ่ง", note: note.trim() || null, visibility: pub ? "public" : "private" });
      setSaved(true);
      setOpen(false);
      router.refresh();
    });

  const addPhoto = (file: File) =>
    run(async () => {
      const fd = new FormData();
      fd.append("photo", file);
      const res = await fetch(`/api/v1/activities/${id}/photos`, { method: "POST", body: fd });
      const json = (await res.json()) as { error?: { message: string } };
      if (!res.ok) throw new Error(json.error?.message ?? m.errors.generic);
      router.refresh();
    });

  const removePhoto = (url: string) =>
    run(async () => {
      await clientApi("DELETE", `/api/v1/activities/${id}/photos`, { url });
      router.refresh();
    });

  const remove = () =>
    run(async () => {
      if (!confirm(m.activities.confirmDelete)) return;
      await clientApi("DELETE", `/api/v1/activities/${id}`);
      router.push("/me/activities");
    });

  return (
    <section className="mt-8 rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
      <ErrorBox message={error} />
      {!open ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" onClick={() => setOpen(true)} className="px-4 py-2 text-sm">
            {m.activities.edit}
          </Button>
          <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()} loading={busy} className="px-4 py-2 text-sm">
            + {m.activities.addPhoto}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) addPhoto(f);
              e.target.value = "";
            }}
          />
          {saved ? <span className="text-sm font-medium text-lime-ink">{m.activities.saved}</span> : null}
          <button type="button" onClick={remove} className="ml-auto py-1 text-sm text-danger underline">
            {m.activities.delete}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <Field label={m.activities.titleField}>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} autoFocus />
          </Field>
          <Field label={m.activities.note}>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} />
          </Field>
          <label className="flex items-center justify-between gap-3 rounded-xl border border-bone-2 px-3 py-2.5">
            <span>
              <span className="block text-sm font-semibold">{m.activities.visibility}</span>
              <span className="block text-xs text-smoke">{m.activities.visibilityHint}</span>
            </span>
            <input type="checkbox" checked={pub} onChange={(e) => setPub(e.target.checked)} className="h-6 w-6 accent-[#8cf53b]" />
          </label>
          {photoUrls.length ? (
            <div className="flex flex-wrap gap-2">
              {photoUrls.map((u) => (
                <button key={u} type="button" onClick={() => removePhoto(u)} className="relative h-16 w-16 overflow-hidden rounded-lg" aria-label={m.records.removePhoto}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={u} alt="" className="h-full w-full object-cover" />
                  <span className="absolute inset-0 flex items-center justify-center bg-navy/50 text-xs font-semibold text-white">ลบ</span>
                </button>
              ))}
            </div>
          ) : null}
          <div className="flex gap-2">
            <Button type="button" onClick={save} loading={busy} className="flex-1">
              {m.records.save}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
              ยกเลิก
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
