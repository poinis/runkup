"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button, ErrorBox, Field, Input } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";

const m = getMessages();

// ลืมรหัสผ่าน: กรอกอีเมล → ส่งลิงก์ตั้งรหัสใหม่ (ทางอีเมล + LINE ถ้าผูกไว้)
export default function ForgotPage() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await clientApi("POST", "/api/v1/auth/password/forgot", { email: new FormData(e.currentTarget).get("email") });
      setSent(true);
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-md px-4 py-8">
      <h1 className="mb-2 text-4xl font-bold leading-none">{m.auth.forgotTitle}</h1>
      <p className="mb-6 text-sm text-smoke">{m.auth.forgotHint}</p>
      {sent ? (
        <div className="rounded-[var(--radius-card)] border border-lime-ink/30 bg-lime-soft p-4 text-sm">
          <div className="font-semibold">{m.auth.forgotSentTitle}</div>
          <p className="mt-1 text-ink-2">{m.auth.forgotSentBody}</p>
          <Link href="/login" className="mt-3 inline-block font-semibold text-lime-ink underline">
            {m.nav.login}
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label={m.auth.email}>
            <Input name="email" type="email" required autoComplete="email" autoFocus />
          </Field>
          <ErrorBox message={error} />
          <Button type="submit" loading={loading} className="w-full">
            {m.auth.forgotSubmit}
          </Button>
          <p className="text-center text-sm text-smoke">
            {m.auth.forgotSocialHint}{" "}
            <Link href="/login" className="font-medium text-ink underline">
              {m.nav.login}
            </Link>
          </p>
        </form>
      )}
    </main>
  );
}
