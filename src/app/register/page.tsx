"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { GoogleButton } from "@/components/google-button";
import { LineButton } from "@/components/line-button";
import { Button, ErrorBox, Field, Input, Select } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";

const m = getMessages();

function RegisterForm() {
  const router = useRouter();
  const params = useSearchParams();
  const via = params.get("via");
  const viaLine = via === "line";
  const viaGoogle = via === "google";
  const viaSocial = viaLine || viaGoogle;
  const [linePending, setLinePending] = useState<{ displayName: string; email?: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // สมัครผ่าน LINE: ดึงชื่อจากโปรไฟล์ LINE มาเติมชื่อเล่น
  useEffect(() => {
    if (!viaSocial) return;
    const provider = viaGoogle ? "google" : "line";
    clientApi<{ pending: { displayName: string; email?: string | null } | null }>("GET", `/api/v1/auth/${provider}/pending`)
      .then((r) => {
        if (!r.pending) router.replace(`/login?error=${provider}_state`);
        else setLinePending(r.pending);
      })
      .catch(() => router.replace(`/login?error=${provider}_failed`));
  }, [viaSocial, viaGoogle, router]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email") ?? "").trim();
    const password = String(f.get("password") ?? "");
    try {
      await clientApi("POST", "/api/v1/auth/email/register", {
        email: email || undefined,
        password: password || undefined,
        handle: f.get("handle"),
        fullName: f.get("fullName"),
        nickname: f.get("nickname"),
        birthDate: f.get("birthDate"),
        gender: f.get("gender"),
        phone: f.get("phone"),
        province: f.get("province"),
        consent: f.get("consent") === "on",
      });
      router.push("/me");
      router.refresh(); // ให้ Nav (server component) เห็น session ใหม่
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {!viaSocial ? (
        <>
          <LineButton href="/api/v1/auth/line/start?mode=login">{m.auth.lineRegister}</LineButton>
          <div className="mt-2">
            <GoogleButton href="/api/v1/auth/google/start?mode=login">{m.auth.googleRegister}</GoogleButton>
          </div>
          <div className="my-5 flex items-center gap-3 text-xs text-smoke">
            <span className="h-px flex-1 bg-bone-2" />
            {m.auth.or}
            <span className="h-px flex-1 bg-bone-2" />
          </div>
        </>
      ) : (
        <p className="mb-5 rounded-lg bg-track-soft px-3 py-2 text-sm text-track-2">{viaGoogle ? m.auth.googleViaHint : m.auth.lineViaHint}</p>
      )}
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label={viaSocial ? m.auth.emailOptional : m.auth.email}>
          <Input name="email" type="email" required={!viaSocial} autoComplete="email" key={linePending?.email ?? "e"} defaultValue={linePending?.email ?? ""} />
        </Field>
        {!viaSocial ? (
          <Field label={m.auth.password} hint={m.auth.passwordHint}>
            <Input name="password" type="password" required minLength={8} autoComplete="new-password" />
          </Field>
        ) : null}
        <Field label={m.auth.handle} hint={m.auth.handleHint}>
          <Input name="handle" required pattern="[a-zA-Z0-9_]{3,20}" autoCapitalize="none" />
        </Field>
        <Field label={m.auth.fullName}>
          <Input name="fullName" required autoComplete="name" />
        </Field>
        <Field label={m.auth.nickname}>
          <Input name="nickname" required key={linePending?.displayName ?? "n"} defaultValue={linePending?.displayName ?? ""} />
        </Field>
        <Field label={m.auth.birthDate}>
          <Input name="birthDate" type="date" required />
        </Field>
        <Field label={m.auth.gender}>
          <Select name="gender" required defaultValue="">
            <option value="" disabled>
              -
            </option>
            <option value="male">{m.auth.genderMale}</option>
            <option value="female">{m.auth.genderFemale}</option>
            <option value="other">{m.auth.genderOther}</option>
          </Select>
        </Field>
        <Field label={m.auth.phone}>
          <Input name="phone" type="tel" required autoComplete="tel" />
        </Field>
        <Field label={m.auth.province}>
          <Input name="province" required />
        </Field>
        <label className="flex items-start gap-2 text-sm">
          <input name="consent" type="checkbox" required className="mt-1 accent-track" />
          <span>
            {m.auth.consent}{" "}
            <Link href="/privacy" className="underline" target="_blank">
              {m.auth.privacyPolicy}
            </Link>
          </span>
        </label>
        <ErrorBox message={error} />
        <Button type="submit" loading={loading} className="w-full">
          {loading ? m.auth.saving : m.auth.submitRegister}
        </Button>
      </form>
    </>
  );
}

export default function RegisterPage() {
  return (
    <main className="mx-auto max-w-md px-4 py-8">
      <h1 className="mb-6 text-4xl font-bold leading-none">{m.auth.registerTitle}</h1>
      <Suspense>
        <RegisterForm />
      </Suspense>
      <p className="mt-6 text-center text-sm text-smoke">
        {m.auth.haveAccount}{" "}
        <Link href="/login" className="font-medium text-track underline">
          {m.nav.login}
        </Link>
      </p>
    </main>
  );
}
