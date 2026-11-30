"use client";

import Link from "next/link";
import { useState } from "react";

type Member = { runnerId: number; handle: string; name: string; nickname: string; role: string };
type Ev = { id: number; slug: string; title: string; startsAt: string; orgName: string | null; pending: number; confirmed: number };
type Detail = { members: Member[]; events: Ev[] };
const day = (s: string) => new Date(s).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" });

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const j = (await res.json().catch(() => null)) as { data?: T; error?: { message: string } } | null;
  if (!res.ok || !j?.data) throw new Error(j?.error?.message ?? "ไม่สำเร็จ");
  return j.data;
}

export function TeamAdmin({ teamId, role, meId, initial }: { teamId: number; role: "leader" | "staff"; meId: number; initial: Detail }) {
  const base = `/api/v1/ops/teams/${teamId}`;
  const [d, setD] = useState(initial);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const leader = role === "leader";
  const reload = async () => setD(await call<Detail>("GET", base));
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setMsg(null);
    try {
      await fn();
      await reload();
      if (ok) setMsg({ kind: "ok", text: ok });
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "ไม่สำเร็จ" });
    }
  };
  return (
    <div className="mt-4 space-y-4">
      {msg ? (
        <p role={msg.kind === "err" ? "alert" : "status"} className={`text-sm ${msg.kind === "err" ? "text-danger" : "text-track"}`}>
          {msg.text}
        </p>
      ) : null}

      <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">งานที่ทีมดูแล</h2>
          <span className="flex flex-wrap gap-2">
            <Link href={`/ops/teams/${teamId}/pool`} className="inline-flex h-9 items-center rounded-full border border-bone-2 px-3 text-sm font-semibold">
              คลังอาสาของทีม
            </Link>
            <Link href={`/ops/teams/${teamId}/directory`} className="inline-flex h-9 items-center rounded-full border border-bone-2 px-3 text-sm font-semibold">
              อาสาทั้งระบบ
            </Link>
          </span>
        </div>
        {d.events.length ? (
          <ul className="mt-2 divide-y divide-bone-2">
            {d.events.map((e) => (
              <li key={e.id}>
                <Link href={`/ops/teams/${teamId}/events/${e.id}`} className="flex items-center gap-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{e.title}</span>
                    <span className="block text-xs text-smoke">
                      {day(e.startsAt)}
                      {e.orgName ? ` · ${e.orgName}` : ""} · ยืนยันแล้ว {e.confirmed} · รออนุมัติ {e.pending}
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-smoke">
                    ›
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-smoke">ยังไม่ได้ผูกงาน ขอรหัสเชิญ 6 ตัวจากผู้จัดงาน</p>
        )}
        {leader ? (
          <form
            className="mt-3 flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const input = e.currentTarget.elements.namedItem("code") as HTMLInputElement;
              void run(async () => {
                const r = await call<{ event: { title: string } }>("POST", `${base}/join`, { code: String(f.get("code") ?? "") });
                input.value = "";
                setMsg({ kind: "ok", text: `ผูกกับ ${r.event.title} แล้ว` });
              });
            }}
          >
            <input name="code" required minLength={6} maxLength={6} placeholder="รหัสเชิญ 6 ตัว" aria-label="รหัสเชิญจากผู้จัด" autoCapitalize="characters" className="h-10 w-40 rounded-lg border border-bone-2 bg-surface px-3 font-mono uppercase tracking-widest" />
            <button type="submit" className="h-10 rounded-full bg-navy px-4 text-sm font-semibold text-[#f3f2ec]">
              ผูกงาน
            </button>
          </form>
        ) : null}
      </section>

      <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
        <h2 className="text-lg font-bold">ทีมงาน</h2>
        <ul className="mt-2 divide-y divide-bone-2">
          {d.members.map((m) => (
            <li key={m.runnerId} className="flex flex-wrap items-center gap-2 py-2">
              <span className="min-w-0 flex-1">
                <b>{m.name}</b> <span className="text-sm text-smoke">@{m.handle}</span>
                <span className="block text-xs text-smoke">{m.role === "leader" ? "หัวหน้าทีม" : "ทีมงาน"}</span>
              </span>
              {leader && m.runnerId !== meId ? (
                <>
                  <button type="button" onClick={() => run(() => call("POST", `${base}/members`, { handle: m.handle, role: m.role === "leader" ? "staff" : "leader" }), "เปลี่ยนบทบาทแล้ว")} className="h-9 rounded-full border border-bone-2 px-3 text-sm font-semibold">
                    {m.role === "leader" ? "เป็นทีมงาน" : "ตั้งเป็นหัวหน้า"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(`เอา ${m.name} ออกจากทีม?`)) void run(() => call("DELETE", `${base}/members/${m.runnerId}`), "เอาออกแล้ว");
                    }}
                    className="h-9 rounded-full border border-bone-2 px-3 text-sm font-semibold text-danger"
                  >
                    เอาออก
                  </button>
                </>
              ) : null}
            </li>
          ))}
        </ul>
        {leader ? (
          <form
            className="mt-3 flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const input = e.currentTarget.elements.namedItem("handle") as HTMLInputElement;
              void run(async () => {
                await call("POST", `${base}/members`, { handle: input.value, role: "staff" });
                input.value = "";
              }, "เพิ่มทีมงานแล้ว");
            }}
          >
            <input name="handle" required placeholder="ชื่อผู้ใช้ RunKup เช่น @somchai" aria-label="ชื่อผู้ใช้ที่จะเพิ่ม" className="h-10 min-w-0 flex-1 rounded-lg border border-bone-2 bg-surface px-3" />
            <button type="submit" className="h-10 rounded-full bg-navy px-4 text-sm font-semibold text-[#f3f2ec]">
              เพิ่มทีมงาน
            </button>
          </form>
        ) : null}
        <p className="mt-2 text-xs text-smoke">ทีมงานรับสมัคร ยืนยัน และจ่ายค่าตอบแทนอาสาได้ หัวหน้าทีมจัดการทีมงานและผูกงานได้</p>
      </section>
    </div>
  );
}
