"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, ErrorBox, Field, Input } from "@/components/ui";
import { bibFirst, bibLast, bibRangeIssues } from "@/lib/bib";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";
import type { toEventDto } from "@/services/events";
import type { toAddonDto, toDistanceDto } from "@/services/race";
import { ShirtSettings } from "./shirt-settings";

const m = getMessages();
type EventDto = ReturnType<typeof toEventDto>;
type Distance = ReturnType<typeof toDistanceDto>;
type Addon = ReturnType<typeof toAddonDto>;

type DistanceDraft = { label: string; km: string; price: string; quota: string; bibPrefix: string; bibStart: string; bibDigits: string };
type AddonDraft = { name: string; price: string };

const toDraft = (d: Distance): DistanceDraft => ({
  label: d.label,
  km: String(d.distanceM / 1000),
  price: String(d.price),
  quota: String(d.quota),
  bibPrefix: d.bibPrefix ?? "",
  bibStart: String(d.bibStart),
  bibDigits: String(d.bibDigits ?? 4),
});
const toRange = (r: DistanceDraft) => ({ label: r.label.trim() || "?", bibPrefix: r.bibPrefix.trim() || null, bibStart: Number(r.bibStart || 1), bibDigits: Number(r.bibDigits || 4), quota: Number(r.quota || 0) });
const emptyDistance: DistanceDraft = { label: "", km: "", price: "0", quota: "100", bibPrefix: "", bibStart: "1", bibDigits: "4" };

function useSave() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<unknown>) {
    setError(null);
    setSaved(false);
    setBusy(true);
    try {
      await fn();
      setSaved(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }
  return { error, saved, busy, run };
}

// ตั้งค่าเฉพาะ Race: ระยะ / add-on / ข้อมูลผู้จัด / ฟิลด์อ่อนไหว / เวลาชำระ
type ShirtsProp = { mode: string; cutoffAt: string | Date | null; afterCutoff: boolean; sizes: { label: string; stock: number | null }[] };

export function RaceSettings({ event, distances, addons, shirts }: { event: EventDto; distances: Distance[]; addons: Addon[]; shirts: ShirtsProp }) {
  return (
    <div className="space-y-6">
      <DistancesSection eventId={event.id} initial={distances} />
      <ShirtSettings eventId={event.id} mode={shirts.mode} cutoffAt={shirts.cutoffAt} sizes={shirts.sizes} afterCutoff={shirts.afterCutoff} />
      <AddonsSection eventId={event.id} initial={addons} />
      <OrganizerSection event={event} />
    </div>
  );
}

function DistancesSection({ eventId, initial }: { eventId: number; initial: Distance[] }) {
  const [rows, setRows] = useState<DistanceDraft[]>(initial.length ? initial.map(toDraft) : [{ ...emptyDistance }]);
  const s = useSave();
  const set = (i: number, k: keyof DistanceDraft, v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const bibIssues = bibRangeIssues(rows.filter((r) => r.label.trim() && Number(r.quota) > 0).map(toRange));
  const cell = "w-full rounded-md border border-ink/25 bg-surface px-2 py-1.5 text-sm outline-none focus:border-track";

  return (
    <Card>
      <h2 className="text-xl font-bold">{m.race.distances}</h2>
      <p className="mb-3 text-xs text-smoke">{m.race.distancesHint}</p>
      <div className="space-y-3">
        {rows.map((r, i) => (
          <div key={i} className="rounded-lg border border-bone-2 p-2">
            <div className="grid grid-cols-[1fr_72px_84px_72px] gap-2">
              <input className={cell} placeholder={m.race.label} value={r.label} onChange={(e) => set(i, "label", e.target.value)} />
              <input className={cell} placeholder={m.race.distanceKm} type="number" step="any" value={r.km} onChange={(e) => set(i, "km", e.target.value)} />
              <input className={cell} placeholder={m.race.price} type="number" value={r.price} onChange={(e) => set(i, "price", e.target.value)} />
              <input className={cell} placeholder={m.race.quota} type="number" value={r.quota} onChange={(e) => set(i, "quota", e.target.value)} />
            </div>
            <div className="mt-2 flex items-center gap-2 text-xs text-smoke">
              <span>{m.race.bibPrefix}</span>
              <input className={`${cell} w-16`} value={r.bibPrefix} maxLength={5} onChange={(e) => set(i, "bibPrefix", e.target.value)} />
              <span>{m.race.bibStart}</span>
              <input className={`${cell} w-24`} type="number" value={r.bibStart} onChange={(e) => set(i, "bibStart", e.target.value)} />
              <span>{m.race.bibDigits}</span>
              <select className={`${cell} w-16`} value={r.bibDigits} onChange={(e) => set(i, "bibDigits", e.target.value)}>
                {[3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              <button type="button" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} className="ml-auto text-danger underline">
                ลบ
              </button>
            </div>
            {Number(r.quota) > 0 ? (
              <div className="mt-1 text-xs text-smoke">
                {m.race.bibPreview} <span className="font-semibold text-ink tabular-nums">{bibFirst(toRange(r))}</span> – <span className="font-semibold text-ink tabular-nums">{bibLast(toRange(r))}</span>
              </div>
            ) : null}
          </div>
        ))}
      </div>
      {bibIssues.length ? (
        <ul className="mt-3 space-y-1 rounded-lg border border-danger/40 bg-danger-soft/40 p-3 text-xs text-danger">
          {bibIssues.map((x) => (
            <li key={x}>⚠ {x}</li>
          ))}
        </ul>
      ) : null}
      <button type="button" onClick={() => setRows((r) => [...r, { ...emptyDistance }])} className="mt-3 text-sm font-medium text-track underline">
        {m.race.addDistance}
      </button>
      <ErrorBox message={s.error} />
      <div className="mt-3 flex items-center gap-3">
        <Button
          loading={s.busy}
          onClick={() =>
            s.run(() =>
              clientApi("PUT", `/api/v1/events/${eventId}/distances`, {
                distances: rows.map((r) => ({
                  label: r.label.trim(),
                  distanceM: Math.round(Number(r.km) * 1000),
                  price: Number(r.price || 0),
                  quota: Number(r.quota || 0),
                  bibPrefix: r.bibPrefix.trim() || null,
                  bibStart: Number(r.bibStart || 1),
                  bibDigits: Number(r.bibDigits || 4),
                })),
              }),
            )
          }
          className="px-4 py-2 text-sm"
        >
          {m.race.saveSection}
        </Button>
        {s.saved ? <span className="text-sm text-track">{m.race.saved}</span> : null}
      </div>
    </Card>
  );
}

function AddonsSection({ eventId, initial }: { eventId: number; initial: Addon[] }) {
  const [rows, setRows] = useState<AddonDraft[]>(initial.map((a) => ({ name: a.name, price: String(a.price) })));
  const s = useSave();
  const cell = "w-full rounded-md border border-ink/25 bg-surface px-2 py-1.5 text-sm outline-none focus:border-track";
  return (
    <Card>
      <h2 className="text-xl font-bold">{m.race.addons}</h2>
      <p className="mb-3 text-xs text-smoke">{m.race.addonsHint}</p>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-[1fr_100px_auto] items-center gap-2">
            <input className={cell} placeholder={m.race.addonName} value={r.name} onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} />
            <input className={cell} type="number" placeholder={m.race.price} value={r.price} onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, price: e.target.value } : y)))} />
            <button type="button" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} className="text-xs text-danger underline">
              ลบ
            </button>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => setRows((r) => [...r, { name: "", price: "0" }])} className="mt-3 text-sm font-medium text-track underline">
        {m.race.addAddon}
      </button>
      <ErrorBox message={s.error} />
      <div className="mt-3 flex items-center gap-3">
        <Button
          loading={s.busy}
          onClick={() => s.run(() => clientApi("PUT", `/api/v1/events/${eventId}/addons`, { addons: rows.map((r) => ({ name: r.name.trim(), price: Number(r.price || 0) })) }))}
          className="px-4 py-2 text-sm"
        >
          {m.race.saveSection}
        </Button>
        {s.saved ? <span className="text-sm text-track">{m.race.saved}</span> : null}
      </div>
    </Card>
  );
}

function OrganizerSection({ event }: { event: EventDto }) {
  const s = useSave();
  const od = event.organizerDetails;
  const [fields, setFields] = useState<string[]>(event.requiredPrivateFields);
  const toggle = (k: string) => setFields((f) => (f.includes(k) ? f.filter((x) => x !== k) : [...f, k]));

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const g = (k: string) => String(f.get(k) ?? "").trim();
    await s.run(() =>
      clientApi("PATCH", `/api/v1/events/${event.id}`, {
        organizerDetails: { orgName: g("orgName"), bankName: g("bankName"), bankAccount: g("bankAccount"), bankAccountName: g("bankAccountName"), contactPhone: g("contactPhone") },
        requiredPrivateFields: fields,
        paymentWindowHours: Number(f.get("paymentWindowHours") || 24),
      }),
    );
  }

  return (
    <Card>
      <form onSubmit={save} className="space-y-4">
        <div>
          <h2 className="text-xl font-bold">{m.race.organizerDetails}</h2>
          <p className="text-xs text-smoke">{m.race.organizerHint}</p>
        </div>
        <Field label={m.race.orgName}>
          <Input name="orgName" defaultValue={od.orgName ?? ""} required />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={m.race.bankName}>
            <Input name="bankName" defaultValue={od.bankName ?? ""} required />
          </Field>
          <Field label={m.race.bankAccount}>
            <Input name="bankAccount" inputMode="numeric" defaultValue={od.bankAccount ?? ""} required />
          </Field>
        </div>
        <Field label={m.race.bankAccountName}>
          <Input name="bankAccountName" defaultValue={od.bankAccountName ?? ""} required />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={m.race.contactPhone}>
            <Input name="contactPhone" type="tel" defaultValue={od.contactPhone ?? ""} required />
          </Field>
          <Field label={m.race.paymentWindowHours}>
            <Input name="paymentWindowHours" type="number" min={1} max={168} defaultValue={event.paymentWindowHours} />
          </Field>
        </div>
        <div>
          <div className="mb-1.5 text-sm font-medium text-ink-2">{m.race.requiredPrivateFields}</div>
          <div className="flex flex-wrap gap-3 text-sm">
            {Object.entries(m.race.pf).map(([k, label]) => (
              <label key={k} className="flex items-center gap-1.5">
                <input type="checkbox" checked={fields.includes(k)} onChange={() => toggle(k)} className="accent-track" /> {label}
              </label>
            ))}
          </div>
        </div>
        <ErrorBox message={s.error} />
        <div className="flex items-center gap-3">
          <Button type="submit" loading={s.busy} className="px-4 py-2 text-sm">
            {m.race.saveSection}
          </Button>
          {s.saved ? <span className="text-sm text-track">{m.race.saved}</span> : null}
        </div>
      </form>
    </Card>
  );
}
