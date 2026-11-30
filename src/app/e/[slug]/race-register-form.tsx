"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ErrorBox, Field, Input, Select } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";

const m = getMessages();

type Distance = { id: number; label: string; distanceM: number; price: number; quota: number; left: number };
type Addon = { id: number; name: string; price: number };
type Props = {
  eventId: number;
  distances: Distance[];
  addons: Addon[];
  loggedIn: boolean;
  registrationOpen: boolean;
  missingPrivate: string[]; // ฟิลด์อ่อนไหวที่ต้องกรอกเพิ่ม
  shirts: { mode: string; sizes: { label: string; left: number | null }[] };
  defaultShirtSize: string | null;
};

const baht = (n: number) => `${n.toLocaleString("th-TH")}฿`;
const kmNum = (meters: number) => {
  const km = meters / 1000;
  return Number.isInteger(km) ? String(km) : km.toFixed(km * 10 === Math.floor(km * 10) ? 1 : 3).replace(/0+$/, "").replace(/\.$/, "");
};

// ฟอร์มสมัคร Race ตาม mockup: การ์ดระยะเลขใหญ่ → ไซซ์เสื้อ → เสริม → แถบล่างติดจอ ราคา + ปุ่มสมัคร (ส้ม)
export function RaceRegisterForm({ eventId, distances, addons, loggedIn, registrationOpen, missingPrivate, shirts, defaultShirtSize }: Props) {
  const router = useRouter();
  const [distanceId, setDistanceId] = useState<number | null>(distances.find((d) => d.left > 0)?.id ?? null);
  const [addonIds, setAddonIds] = useState<number[]>([]);
  const hasShirt = shirts.mode !== "none";
  const [shirtSize, setShirtSize] = useState<string>(() => {
    if (!hasShirt) return "";
    const ok = shirts.sizes.find((s) => s.label === (defaultShirtSize ?? "").toUpperCase() && (s.left === null || s.left > 0));
    return ok?.label ?? "";
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const chosen = distances.find((d) => d.id === distanceId);
  const total = (chosen?.price ?? 0) + addons.filter((a) => addonIds.includes(a.id)).reduce((s, a) => s + a.price, 0);
  const canSubmit = Boolean(distanceId) && (!hasShirt || Boolean(shirtSize));

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!distanceId) return;
    setError(null);
    setBusy(true);
    const f = new FormData(e.currentTarget);
    const g = (k: string) => String(f.get(k) ?? "").trim() || null;
    const priv = missingPrivate.length
      ? {
          nationalId: missingPrivate.includes("nationalId") ? g("nationalId") : undefined,
          bloodType: missingPrivate.includes("bloodType") ? g("bloodType") : undefined,
          emergencyName: missingPrivate.includes("emergency") ? g("emergencyName") : undefined,
          emergencyPhone: missingPrivate.includes("emergency") ? g("emergencyPhone") : undefined,
        }
      : undefined;
    try {
      const res = await clientApi<{ registration: { id: number } }>("POST", `/api/v1/events/${eventId}/registrations`, {
        distanceId,
        addonIds,
        shirtSize: hasShirt ? shirtSize || undefined : undefined,
        private: priv,
      });
      router.push(`/registrations/${res.registration.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} id="register" className="mt-6">
      <h2 className="text-lg font-bold">{m.reg.chooseDistance}</h2>
      <div className="mt-2 space-y-2">
        {distances.map((d) => {
          const full = d.left <= 0;
          const on = distanceId === d.id;
          return (
            <label
              key={d.id}
              className={`flex cursor-pointer items-center gap-3 rounded-[var(--radius-card)] border px-4 py-3.5 ${
                full ? "opacity-50" : on ? "border-lime-ink bg-lime-soft" : "border-bone-2 bg-surface"
              }`}
            >
              <input type="radio" name="distance" disabled={full || !loggedIn || !registrationOpen} checked={on} onChange={() => setDistanceId(d.id)} className="sr-only" />
              <div className={`w-16 shrink-0 font-display text-2xl font-bold tabular-nums ${on ? "text-lime-ink" : ""}`}>{kmNum(d.distanceM)}</div>
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{d.label}</div>
                <div className="text-xs text-smoke">{full ? m.reg.full : `${m.reg.left} ${d.left.toLocaleString("th-TH")} ที่`}</div>
              </div>
              <div className="font-display text-lg font-bold tabular-nums">{d.price === 0 ? m.race.free : baht(d.price)}</div>
            </label>
          );
        })}
      </div>

      {loggedIn && registrationOpen ? (
        <>
          {hasShirt ? (
            <>
              <h2 className="mt-6 text-lg font-bold">{m.shirt.chooseSize}</h2>
              <div className="mt-2 flex flex-wrap gap-2">
                {shirts.sizes.map((s) => {
                  const out = s.left !== null && s.left <= 0;
                  return (
                    <button
                      key={s.label}
                      type="button"
                      disabled={out}
                      onClick={() => setShirtSize(s.label)}
                      className={`rounded-xl border px-3.5 py-2 text-sm font-semibold disabled:opacity-40 ${shirtSize === s.label ? "border-lime-ink bg-lime-soft text-lime-ink" : "border-bone-2 bg-surface"}`}
                    >
                      {s.label}
                      {out ? ` (${m.shirt.outOfStock})` : s.left !== null ? ` · ${s.left}` : ""}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setShirtSize("none")}
                  className={`rounded-xl border px-3.5 py-2 text-sm font-semibold ${shirtSize === "none" ? "border-lime-ink bg-lime-soft text-lime-ink" : "border-bone-2 bg-surface"}`}
                >
                  {m.shirt.noShirt}
                </button>
              </div>
            </>
          ) : null}

          {addons.length ? (
            <>
              <h2 className="mt-6 text-lg font-bold">{m.reg.addons}</h2>
              <div className="mt-2 space-y-2">
                {addons.map((a) => {
                  const on = addonIds.includes(a.id);
                  return (
                    <label key={a.id} className={`flex cursor-pointer items-center gap-3 rounded-[var(--radius-card)] border px-4 py-3 ${on ? "border-lime-ink bg-lime-soft" : "border-bone-2 bg-surface"}`}>
                      <input type="checkbox" checked={on} onChange={(e) => setAddonIds((x) => (e.target.checked ? [...x, a.id] : x.filter((y) => y !== a.id)))} className="h-5 w-5 accent-[#8cf53b]" />
                      <span className="flex-1 font-medium">{a.name}</span>
                      <span className="font-display font-semibold tabular-nums">+{baht(a.price)}</span>
                    </label>
                  );
                })}
              </div>
            </>
          ) : null}

          {missingPrivate.length ? (
            <div className="mt-6 space-y-3 rounded-[var(--radius-card)] border border-bib/40 bg-bib-soft/50 p-4">
              <div className="text-sm font-semibold">{m.reg.privateNeeded}</div>
              {missingPrivate.includes("nationalId") ? (
                <Field label={m.me.nationalId}>
                  <Input name="nationalId" inputMode="numeric" pattern="\d{13}" required />
                </Field>
              ) : null}
              {missingPrivate.includes("bloodType") ? (
                <Field label={m.me.bloodType}>
                  <Select name="bloodType" required defaultValue="">
                    <option value="" disabled>
                      -
                    </option>
                    {["A", "B", "AB", "O"].map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : null}
              {missingPrivate.includes("emergency") ? (
                <div className="grid grid-cols-2 gap-3">
                  <Field label={m.me.emergencyName}>
                    <Input name="emergencyName" required />
                  </Field>
                  <Field label={m.me.emergencyPhone}>
                    <Input name="emergencyPhone" type="tel" required />
                  </Field>
                </div>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}

      <ErrorBox message={error} />

      {/* แถบล่างติดจอ */}
      <div className="fixed inset-x-0 bottom-[calc(3.6rem+env(safe-area-inset-bottom))] z-10 md:bottom-0 border-t border-bone-2 bg-bone/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          <div className="min-w-0">
            <div className="truncate text-[11px] text-smoke">{chosen ? `${chosen.label}${hasShirt && shirtSize && shirtSize !== "none" ? ` · เสื้อ ${shirtSize}` : ""}` : m.reg.chooseDistance}</div>
            <div className="font-display text-2xl font-bold leading-none tabular-nums">{total === 0 ? m.race.free : baht(total)}</div>
          </div>
          {!loggedIn ? (
            <a href={`/login?next=/e/${eventId}`} className="flex h-13 flex-1 items-center justify-center rounded-full bg-bib px-5 py-3.5 font-display text-base font-bold text-navy">
              {m.events.loginToJoin}
            </a>
          ) : !registrationOpen ? (
            <span className="flex flex-1 items-center justify-center rounded-full bg-surface-2 px-5 py-3.5 text-sm font-semibold text-smoke">{m.events.registrationClosed}</span>
          ) : (
            <button
              type="submit"
              disabled={busy || !canSubmit}
              className="flex flex-1 items-center justify-center rounded-full bg-bib px-5 py-3.5 font-display text-base font-bold text-navy transition hover:bg-bib-2 disabled:opacity-50"
            >
              {busy ? m.auth.saving : total === 0 ? m.reg.submitFree : "สมัครวิ่ง"}
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
