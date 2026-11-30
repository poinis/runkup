"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ErrorBox, Field, Input } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";

const m = getMessages();

export function DeleteForm({ hasEmail }: { hasEmail: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (f.get("confirm") !== "on") return;
    setBusy(true);
    setError(null);
    try {
      await clientApi("DELETE", "/api/v1/me", hasEmail ? { password: f.get("password") } : { confirm: true });
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {hasEmail ? (
        <Field label={m.account.confirmPassword}>
          <Input name="password" type="password" required autoComplete="current-password" />
        </Field>
      ) : null}
      <label className="flex items-start gap-2 text-sm">
        <input name="confirm" type="checkbox" required className="mt-1 accent-danger" />
        {m.account.confirmLine}
      </label>
      <ErrorBox message={error} />
      <button type="submit" disabled={busy} className="w-full rounded-lg bg-danger-strong px-4 py-3 font-semibold text-white disabled:opacity-50">
        {m.account.deleteButton}
      </button>
    </form>
  );
}
