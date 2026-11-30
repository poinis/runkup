"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, ErrorBox, Field, Input, Select } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";
import { fromLocalInput, toLocalInput } from "@/lib/format";

const m = getMessages();

type SizeRow = { label: string; stock: string };
type Props = { eventId: number; mode: string; cutoffAt: string | Date | null; sizes: { label: string; stock: number | null }[]; afterCutoff: boolean };

const DEFAULT_SIZES = ["XS", "S", "M", "L", "XL", "2XL"];

// ตั้งค่าเสื้อ 3 โหมด (ดู GLOSSARY: Shirt Order Cutoff / Shirt Stock)
export function ShirtSettings({ eventId, mode: initialMode, cutoffAt, sizes: initialSizes, afterCutoff }: Props) {
  const router = useRouter();
  const [mode, setMode] = useState(initialMode);
  const [rows, setRows] = useState<SizeRow[]>(
    initialSizes.length ? initialSizes.map((s) => ({ label: s.label, stock: s.stock === null ? "" : String(s.stock) })) : DEFAULT_SIZES.map((l) => ({ label: l, stock: "" })),
  );
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const stockRequired = mode === "limited" || (mode === "cutoff" && afterCutoff);
  const cell = "w-full rounded-md border border-ink/25 bg-surface px-2 py-1.5 text-sm outline-none focus:border-track";

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    setBusy(true);
    const f = new FormData(e.currentTarget);
    const cutoff = String(f.get("cutoffAt") ?? "");
    try {
      await clientApi("PUT", `/api/v1/events/${eventId}/shirts`, {
        mode,
        cutoffAt: mode === "cutoff" && cutoff ? fromLocalInput(cutoff) : null,
        sizes: mode === "none" ? [] : rows.filter((r) => r.label.trim()).map((r) => ({ label: r.label.trim(), stock: r.stock.trim() === "" ? null : Number(r.stock) })),
      });
      setSaved(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <form onSubmit={save} className="space-y-4">
        <h2 className="text-xl font-bold">{m.shirt.title}</h2>
        <Field label={m.shirt.mode} hint={m.shirt.modeHint[mode]}>
          <Select value={mode} onChange={(e) => setMode(e.target.value)}>
            {Object.entries(m.shirt.modes).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        {mode === "cutoff" ? (
          <Field label={m.shirt.cutoffAt}>
            <Input name="cutoffAt" type="datetime-local" defaultValue={toLocalInput(cutoffAt)} required />
          </Field>
        ) : null}
        {mode !== "none" ? (
          <div>
            <div className="mb-1.5 flex justify-between text-sm font-medium text-ink-2">
              <span>{m.shirt.sizes}</span>
              <span>
                {m.shirt.stock} {stockRequired ? "" : `(${m.shirt.unlimited})`}
              </span>
            </div>
            <div className="space-y-2">
              {rows.map((r, i) => (
                <div key={i} className="grid grid-cols-[1fr_120px_auto] items-center gap-2">
                  <input className={cell} value={r.label} maxLength={10} onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))} />
                  <input
                    className={cell}
                    type="number"
                    min={0}
                    placeholder={stockRequired ? "0" : m.shirt.unlimited}
                    value={r.stock}
                    onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, stock: e.target.value } : y)))}
                  />
                  <button type="button" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} className="text-xs text-danger underline">
                    ลบ
                  </button>
                </div>
              ))}
            </div>
            <button type="button" onClick={() => setRows((r) => [...r, { label: "", stock: "" }])} className="mt-2 text-sm font-medium text-track underline">
              {m.shirt.addSize}
            </button>
          </div>
        ) : null}
        <ErrorBox message={error} />
        <div className="flex items-center gap-3">
          <Button type="submit" loading={busy} className="px-4 py-2 text-sm">
            {m.race.saveSection}
          </Button>
          {saved ? <span className="text-sm text-track">{m.race.saved}</span> : null}
        </div>
      </form>
    </Card>
  );
}
