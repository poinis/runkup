"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, ErrorBox, Field, Input, Textarea } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";
import { fromLocalInput, toLocalInput } from "@/lib/format";
import type { toEventDto } from "@/services/events";

const m = getMessages();

type EventDto = ReturnType<typeof toEventDto>;
type Props = { event?: EventDto; type?: "meetup" | "race" | "virtual" };

// ฟอร์มสร้าง/แก้ไข Event (ticket 04: Meetup) — ใช้ทั้ง /events/new และ /events/[id]/edit
export function EventForm({ event, type = "meetup" }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [latLng, setLatLng] = useState(event?.lat != null && event?.lng != null ? `${event.lat}, ${event.lng}` : "");
  const isVirtual = (event?.type ?? type) === "virtual";

  function useMyLocation() {
    navigator.geolocation?.getCurrentPosition(
      (pos) => setLatLng(`${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`),
      () => setError("อ่านตำแหน่งไม่ได้"),
    );
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const f = new FormData(e.currentTarget);
    const [latS, lngS] = latLng.split(",").map((s) => s.trim());
    const lat = latS ? Number(latS) : null;
    const lng = lngS ? Number(lngS) : null;
    const km = String(f.get("distanceKm") ?? "").trim();
    const payload = {
      title: f.get("title"),
      description: f.get("description"),
      startsAt: fromLocalInput(String(f.get("startsAt"))),
      locationName: f.get("locationName"),
      lat: Number.isFinite(lat) ? lat : null,
      lng: Number.isFinite(lng) ? lng : null,
      province: f.get("province"),
      distanceM: km ? Math.round(Number(km) * 1000) : null,
      registrationOpensAt: fromLocalInput(String(f.get("registrationOpensAt"))),
      registrationClosesAt: fromLocalInput(String(f.get("registrationClosesAt"))),
      ...(isVirtual
        ? {
            endsAt: fromLocalInput(String(f.get("endsAt"))),
            virtual: { targetDistanceM: Math.round(Number(f.get("targetKm")) * 1000), cumulative: f.get("cumulative") === "on" },
          }
        : {}),
    };
    try {
      if (event) {
        await clientApi("PATCH", `/api/v1/events/${event.id}`, payload);
        router.push(`/events/${event.id}/edit`);
      } else {
        const res = await clientApi<{ event: EventDto }>("POST", "/api/v1/events", { type, ...payload });
        router.push(`/events/${res.event.id}/edit`);
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setLoading(false);
    }
  }

  const now = new Date();
  const defaultStart = event?.startsAt ?? new Date(now.getTime() + 86_400_000);

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div>
        <div className="space-y-4">
          <Field label={m.events.title}>
            <Input name="title" defaultValue={event?.title ?? ""} required minLength={2} maxLength={120} />
          </Field>
          <Field label={m.events.description}>
            <Textarea name="description" defaultValue={event?.description ?? ""} rows={4} />
          </Field>
          <Field label={m.events.startsAt}>
            <Input name="startsAt" type="datetime-local" defaultValue={toLocalInput(defaultStart)} required />
          </Field>
          <Field label={m.events.locationName}>
            <Input name="locationName" defaultValue={event?.locationName ?? ""} required />
          </Field>
          <Field label={m.events.latLng} hint="เช่น 13.7308, 100.5418">
            <div className="flex gap-2">
              <Input value={latLng} onChange={(e) => setLatLng(e.target.value)} placeholder="lat, lng" />
              <button type="button" onClick={useMyLocation} className="shrink-0 rounded-lg border border-ink/20 bg-surface px-3 text-sm font-medium hover:border-ink">
                {m.events.useMyLocation}
              </button>
            </div>
          </Field>
          <Field label={m.events.province}>
            <Input name="province" defaultValue={event?.province ?? ""} required />
          </Field>
          {!isVirtual ? (
            <Field label={m.events.distanceKm}>
              <Input name="distanceKm" type="number" step="0.1" min="0" defaultValue={event?.distanceM ? event.distanceM / 1000 : ""} />
            </Field>
          ) : (
            <div className="space-y-3 rounded-lg bg-bone-2/60 p-3">
              <Field label={m.virtual.endsAt}>
                <Input name="endsAt" type="datetime-local" defaultValue={toLocalInput(event?.endsAt ?? new Date(now.getTime() + 30 * 86_400_000))} required />
              </Field>
              <Field label={m.virtual.targetKm}>
                <Input name="targetKm" type="number" step="any" min="0.1" defaultValue={event?.virtual?.targetDistanceM ? event.virtual.targetDistanceM / 1000 : ""} required />
              </Field>
              <label className="flex items-start gap-2 text-sm">
                <input name="cumulative" type="checkbox" defaultChecked={event?.virtual?.cumulative ?? false} className="mt-1 accent-track" />
                <span>
                  {m.virtual.cumulative}
                  <span className="block text-xs text-smoke">{m.virtual.cumulativeHint}</span>
                </span>
              </label>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label={m.events.registrationOpensAt}>
              <Input name="registrationOpensAt" type="datetime-local" defaultValue={toLocalInput(event?.registrationOpensAt ?? now)} required />
            </Field>
            <Field label={m.events.registrationClosesAt}>
              <Input name="registrationClosesAt" type="datetime-local" defaultValue={toLocalInput(event?.registrationClosesAt ?? defaultStart)} required />
            </Field>
          </div>
        </div>
      </div>
      <ErrorBox message={error} />
      <Button type="submit" loading={loading} className="w-full">
        {loading ? m.auth.saving : event ? m.events.save : m.events.saveDraft}
      </Button>
    </form>
  );
}
