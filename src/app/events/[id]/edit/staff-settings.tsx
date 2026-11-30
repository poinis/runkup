"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Card, ErrorBox, Input } from "@/components/ui";
import { getMessages } from "@/i18n";
import { clientApi, ClientApiError } from "@/lib/client-api";

const m = getMessages();
type Role = { id: number; role: string; handle: string; nickname: string; runnerId: string };

// จัดการทีมงาน: เชิญด้วย handle/Runner ID, ถอดได้
export function StaffSettings({ eventId, roles }: { eventId: number; roles: Role[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    setBusy(true);
    try {
      await fn();
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }
  function invite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const handle = String(f.get("handle") ?? "").trim();
    const role = f.get("role") === "controller" ? "controller" : "staff";
    if (!handle) return;
    e.currentTarget.reset();
    run(() => clientApi("POST", `/api/v1/events/${eventId}/roles`, { handle, role }));
  }

  return (
    <Card>
      <h2 className="text-xl font-bold">{m.staff.title}</h2>
      <p className="mb-3 text-xs text-smoke">{m.staff.hint}</p>
      <ul className="divide-y divide-bone-2 border-y border-bone-2 text-sm">
        {roles.map((r) => (
          <li key={r.id} className="flex items-center justify-between py-2">
            <div>
              <span className="font-semibold">{r.nickname}</span> <span className="text-smoke">@{r.handle}</span>
              <span
                className={`ml-2 rounded px-1.5 py-0.5 text-[11px] font-semibold ${r.role === "organizer" ? "bg-track text-primary-fg" : r.role === "controller" ? "bg-sky text-white" : "bg-bib text-navy"}`}
              >
                {r.role === "organizer" ? m.staff.organizer : r.role === "controller" ? m.staff.controller : m.staff.staff}
              </span>
            </div>
            {r.role !== "organizer" ? (
              <button onClick={() => run(() => clientApi("DELETE", `/api/v1/events/${eventId}/roles`, { handle: r.handle }))} disabled={busy} className="text-xs text-danger underline">
                {m.staff.remove}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      <form onSubmit={invite} className="mt-3 flex gap-2">
        <Input name="handle" placeholder={m.staff.invite} autoCapitalize="none" />
        <select name="role" aria-label={m.staff.inviteAs} defaultValue="staff" className="shrink-0 rounded-xl border border-bone-2 bg-surface px-2 text-sm">
          <option value="staff">{m.staff.staff}</option>
          <option value="controller">{m.staff.controller}</option>
        </select>
        <Button type="submit" loading={busy} className="shrink-0 px-4 py-2 text-sm">
          {m.staff.add}
        </Button>
      </form>
      <ErrorBox message={error} />
    </Card>
  );
}
