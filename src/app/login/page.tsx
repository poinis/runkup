"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { GoogleButton } from "@/components/google-button";
import { LineButton } from "@/components/line-button";
import { Button, ErrorBox, Field, Input } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";

const m = getMessages();

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const lineError = params.get("error");
  const next = params.get("next") ?? "/me";
  const [error, setError] = useState<string | null>(lineError ? (m.auth.lineErrors[lineError] ?? m.errors.generic) : null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const f = new FormData(e.currentTarget);
    try {
      await clientApi("POST", "/api/v1/auth/email/login", { email: f.get("email"), password: f.get("password") });
      router.push(next);
      router.refresh(); // ให้ Nav (server component) เห็น session ใหม่
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <LineButton href={`/api/v1/auth/line/start?mode=login&next=${encodeURIComponent(next)}`}>{m.auth.lineLogin}</LineButton>
      <div className="mt-2">
        <GoogleButton href={`/api/v1/auth/google/start?mode=login&next=${encodeURIComponent(next)}`}>{m.auth.googleLogin}</GoogleButton>
      </div>
      <div className="my-5 flex items-center gap-3 text-xs text-smoke">
        <span className="h-px flex-1 bg-bone-2" />
        {m.auth.or}
        <span className="h-px flex-1 bg-bone-2" />
      </div>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label={m.auth.email}>
          <Input name="email" type="email" required autoComplete="email" />
        </Field>
        <Field label={m.auth.password}>
          <Input name="password" type="password" required autoComplete="current-password" />
        </Field>
        <div className="-mt-2 text-right">
          <Link href="/forgot" className="inline-block py-1 text-xs text-smoke underline">
            {m.auth.forgotLink}
          </Link>
        </div>
        <ErrorBox message={error} />
        <Button type="submit" loading={loading} className="w-full">
          {m.auth.submitLogin}
        </Button>
      </form>
    </>
  );
}

export default function LoginPage() {
  return (
    <main className="mx-auto max-w-md px-4 py-8">
      <h1 className="mb-6 text-4xl font-bold leading-none">{m.auth.loginTitle}</h1>
      <Suspense>
        <LoginForm />
      </Suspense>
      <p className="mt-6 text-center text-sm text-smoke">
        {m.auth.noAccount}{" "}
        <Link href="/register" className="font-medium text-track underline">
          {m.nav.register}
        </Link>
      </p>
    </main>
  );
}
