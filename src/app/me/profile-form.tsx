"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Card, ErrorBox, Field, Input, Select } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";
import type { toPrivateDto, toRunnerDto } from "@/services/runners";

const m = getMessages();

type Props = { runner: ReturnType<typeof toRunnerDto>; priv: ReturnType<typeof toPrivateDto> };

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const strOrNull = (f: FormData, k: string) => str(f, k) || null;

export function ProfileForm({ runner, priv }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    setLoading(true);
    const f = new FormData(e.currentTarget);
    try {
      await clientApi("PATCH", "/api/v1/me", {
        handle: str(f, "handle"),
        fullName: str(f, "fullName"),
        nickname: str(f, "nickname"),
        birthDate: str(f, "birthDate"),
        gender: str(f, "gender"),
        phone: str(f, "phone"),
        province: str(f, "province"),
        profileHidden: f.get("profileHidden") === "on",
        notifyEmail: f.get("notifyEmail") === "on",
        notifySocialLine: f.get("notifySocialLine") === "on",
        private: {
          nationalId: strOrNull(f, "nationalId"),
          bloodType: strOrNull(f, "bloodType"),
          emergencyName: strOrNull(f, "emergencyName"),
          emergencyPhone: strOrNull(f, "emergencyPhone"),
          defaultShirtSize: strOrNull(f, "defaultShirtSize"),
        },
      });
      setSaved(true);
      setEditing(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setLoading(false);
    }
  }

  async function logout() {
    await clientApi("POST", "/api/v1/auth/logout");
    router.push("/");
    router.refresh();
  }

  const genderLabel = { male: m.auth.genderMale, female: m.auth.genderFemale, other: m.auth.genderOther }[runner.gender] ?? runner.gender;
  const idMasked = priv.nationalId ? `x-xxxx-xxxxx-${priv.nationalId.slice(-4, -2)}-${priv.nationalId.slice(-2)}` : null;

  // โหมดดู: แสดงข้อมูลอย่างเดียว กด "แก้ไขโปรไฟล์" ถึงจะเป็นช่องกรอก
  if (!editing) {
    return (
      <div className="space-y-6">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xl font-bold">{m.me.basic}</h2>
            <Button type="button" variant="secondary" onClick={() => setEditing(true)} className="px-4 py-2 text-sm">
              {m.me.edit}
            </Button>
          </div>
          {saved ? <p className="mb-3 text-sm font-medium text-lime-ink">{m.me.saved}</p> : null}
          <dl className="divide-y divide-bone-2 rounded-[var(--radius-card)] border border-bone-2 bg-surface px-4">
            <Row k={m.auth.handle} v={`@${runner.handle}`} />
            <Row k={m.auth.fullName} v={runner.fullName} />
            <Row k={m.auth.nickname} v={runner.nickname} />
            <Row k={m.auth.birthDate} v={runner.birthDate} />
            <Row k={m.auth.gender} v={genderLabel} />
            <Row k={m.auth.phone} v={runner.phone} />
            <Row k={m.auth.province} v={runner.province} />
            <Row k={m.me.profileHidden} v={runner.profileHidden ? m.me.on : m.me.off} />
            <Row k={m.me.notifyEmail} v={runner.notifyEmail ? m.me.on : m.me.off} />
            <Row k={m.me.notifySocialLine} v={runner.notifySocialLine ? m.me.on : m.me.off} />
          </dl>
        </section>
        <section>
          <h2 className="mb-3 text-xl font-bold">{m.me.privateSection}</h2>
          <dl className="divide-y divide-bone-2 rounded-[var(--radius-card)] border border-bib/40 bg-bib-soft/40 px-4">
            <Row k={m.me.nationalId} v={idMasked ?? m.me.notSet} />
            <Row k={m.me.bloodType} v={priv.bloodType ?? m.me.notSet} />
            <Row k={m.me.emergencyName} v={priv.emergencyName ?? m.me.notSet} />
            <Row k={m.me.emergencyPhone} v={priv.emergencyPhone ?? m.me.notSet} />
            <Row k={m.me.defaultShirtSize} v={priv.defaultShirtSize ?? m.me.notSet} />
          </dl>
        </section>
        <button type="button" onClick={logout} className="w-full py-2 text-sm text-smoke underline">
          {m.nav.logout}
        </button>
        <a href="/me/delete" className="block py-1 text-center text-xs text-danger underline">
          {m.account.link}
        </a>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div>
        <h2 className="mb-4 text-xl font-bold">{m.me.basic}</h2>
        <div className="space-y-4">
          <Field label={m.auth.handle} hint={m.auth.handleHint}>
            <Input name="handle" defaultValue={runner.handle} required pattern="[a-zA-Z0-9_]{3,20}" />
          </Field>
          <Field label={m.auth.fullName}>
            <Input name="fullName" defaultValue={runner.fullName} required />
          </Field>
          <Field label={m.auth.nickname}>
            <Input name="nickname" defaultValue={runner.nickname} required />
          </Field>
          <Field label={m.auth.birthDate}>
            <Input name="birthDate" type="date" defaultValue={runner.birthDate} required />
          </Field>
          <Field label={m.auth.gender}>
            <Select name="gender" defaultValue={runner.gender}>
              <option value="male">{m.auth.genderMale}</option>
              <option value="female">{m.auth.genderFemale}</option>
              <option value="other">{m.auth.genderOther}</option>
            </Select>
          </Field>
          <Field label={m.auth.phone}>
            <Input name="phone" type="tel" defaultValue={runner.phone} required />
          </Field>
          <Field label={m.auth.province}>
            <Input name="province" defaultValue={runner.province} required />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input name="profileHidden" type="checkbox" defaultChecked={runner.profileHidden} className="accent-track" />
            {m.me.profileHidden}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input name="notifyEmail" type="checkbox" defaultChecked={runner.notifyEmail} className="accent-track" />
            {m.me.notifyEmail}
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input name="notifySocialLine" type="checkbox" defaultChecked={runner.notifySocialLine} className="mt-1 accent-track" />
            <span>
              {m.me.notifySocialLine}
              <span className="block text-xs text-smoke">{m.me.notifySocialLineHint}</span>
            </span>
          </label>
        </div>
      </div>

      <Card className="bg-bib-soft/40">
        <h2 className="mb-1 text-xl font-bold">{m.me.privateSection}</h2>
        <div className="mt-4 space-y-4">
          <Field label={m.me.nationalId}>
            <Input name="nationalId" inputMode="numeric" pattern="\d{13}" defaultValue={priv.nationalId ?? ""} />
          </Field>
          <Field label={m.me.bloodType}>
            <Select name="bloodType" defaultValue={priv.bloodType ?? ""}>
              <option value="">-</option>
              {["A", "B", "AB", "O"].map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={m.me.emergencyName}>
            <Input name="emergencyName" defaultValue={priv.emergencyName ?? ""} />
          </Field>
          <Field label={m.me.emergencyPhone}>
            <Input name="emergencyPhone" type="tel" defaultValue={priv.emergencyPhone ?? ""} />
          </Field>
          <Field label={m.me.defaultShirtSize}>
            <Select name="defaultShirtSize" defaultValue={priv.defaultShirtSize ?? ""}>
              <option value="">-</option>
              {["XS", "S", "M", "L", "XL", "2XL", "3XL"].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Card>

      <ErrorBox message={error} />
            <div className="flex gap-2">
        <Button type="submit" loading={loading} className="flex-1">
          {loading ? m.auth.saving : m.me.save}
        </Button>
        <Button type="button" variant="secondary" onClick={() => setEditing(false)} disabled={loading}>
          {m.me.cancel}
        </Button>
      </div>
    </form>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 text-sm">
      <dt className="shrink-0 text-smoke">{k}</dt>
      <dd className="text-right font-medium">{v || "-"}</dd>
    </div>
  );
}
