"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { Button, ErrorBox, Field, Input } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";

const m = getMessages();

// ตั้งรหัสผ่านใหม่จากลิงก์ ?token=...
function ResetForm() {
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const [error, setError] = useState<string | null>(token ? null : m.auth.resetInvalid);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const p1 = String(f.get("password") ?? "");
    const p2 = String(f.get("password2") ?? "");
    if (p1 !== p2) return setError(m.auth.resetMismatch);
    setError(null);
    setLoading(true);
    try {
      await clientApi("POST", "/api/v1/auth/password/reset", { token, password: p1 });
      setDone(true);
      setTimeout(() => router.push("/login"), 1500);
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <div className="rounded-[var(--radius-card)] border border-lime-ink/30 bg-lime-soft p-4 text-sm">
        <div className="font-semibold">{m.auth.resetDone}</div>
        <Link href="/login" className="mt-2 inline-block font-semibold text-lime-ink underline">
          {m.nav.login}
        </Link>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <Field label={m.auth.newPassword} hint={m.auth.passwordHint}>
        <Input name="password" type="password" required minLength={8} autoComplete="new-password" autoFocus />
      </Field>
      <Field label={m.auth.newPassword2}>
        <Input name="password2" type="password" required minLength={8} autoComplete="new-password" />
      </Field>
      <ErrorBox message={error} />
      <Button type="submit" loading={loading} disabled={!token} className="w-full">
        {m.auth.resetSubmit}
      </Button>
      <p className="text-center text-sm text-smoke">
        <Link href="/forgot" className="underline">
          {m.auth.forgotAgain}
        </Link>
      </p>
    </form>
  );
}

export default function ResetPage() {
  return (
    <main className="mx-auto max-w-md px-4 py-8">
      <h1 className="mb-6 text-4xl font-bold leading-none">{m.auth.resetTitle}</h1>
      <Suspense>
        <ResetForm />
      </Suspense>
    </main>
  );
}
