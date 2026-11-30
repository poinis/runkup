"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function CreateTeam() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-4 h-10 rounded-full bg-navy px-5 text-sm font-semibold text-[#f3f2ec]">
        + สร้างทีมอาสา
      </button>
    );
  return (
    <form
      className="mt-4 space-y-2 rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setErr(null);
        const r = await fetch("/api/v1/ops/teams", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: f.get("name"), about: String(f.get("about") || "") || null }) });
        const j = await r.json().catch(() => null);
        if (!r.ok) return setErr(j?.error?.message ?? "สร้างไม่สำเร็จ");
        router.push(`/ops/teams/${j.data.team.id}`);
      }}
    >
      <label className="block text-sm font-semibold">
        ชื่อทีม
        <input name="name" required minLength={2} maxLength={80} placeholder="เช่น ทีมอาสา Montira" className="mt-1 h-10 w-full rounded-lg border border-bone-2 bg-surface px-2 font-normal" />
      </label>
      <label className="block text-sm font-semibold">
        แนะนำทีม (ผู้สมัครเห็น)
        <textarea name="about" maxLength={500} rows={2} className="mt-1 w-full rounded-lg border border-bone-2 bg-surface p-2 font-normal" />
      </label>
      {err ? (
        <p role="alert" className="text-sm text-danger">
          {err}
        </p>
      ) : null}
      <button type="submit" className="h-10 rounded-full bg-navy px-5 text-sm font-semibold text-[#f3f2ec]">
        สร้างทีม
      </button>
    </form>
  );
}
