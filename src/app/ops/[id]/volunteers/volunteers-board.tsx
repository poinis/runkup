"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

type Settings = { open: boolean; auto: boolean; cancelHours: number; info: string | null; pay: number | null };
type Pos = { id: number; code: string | null; name: string; needCount: number; taken: number };
export type App = {
  id: number;
  status: string;
  teamId?: number | null;
  teamName?: string | null;
  canManage?: boolean;
  note: string | null;
  appliedAt: string;
  cancelReason: string | null;
  runner: { id: number; runnerId: string; handle: string; name: string; nickname: string; phone: string | null; avatarUrl: string | null };
  stats: { came: number; onTime: number; late: number; noShow: number; cancelledLate: number };
  pool?: { status: string; tags: string | null } | null;
  prefs: number[];
  stationId: number | null;
  crewStatus: string | null;
  score?: number | null;
  scoreNote?: string | null;
  payAmount?: number | null;
  paidAt?: string | null;
  slipUrl?: string | null;
  bank?: { name: string | null; account: string | null; holder: string | null; qrUrl: string | null } | null;
};
type Team = { id: number; name: string; about: string | null; linkedAt: string };
type Data = { settings: Settings; positions: Pos[]; applications: App[]; teams?: Team[]; teamInvite?: string | null };
export type Station = { id: number; code: string | null; name: string; needCount: number; openVolunteer: boolean };

export async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const j = (await res.json().catch(() => null)) as { data?: T; error?: { message: string } } | null;
  if (!res.ok || !j?.data) throw new Error(j?.error?.message ?? "ไม่สำเร็จ");
  return j.data;
}
const STATUS: Record<string, [string, string]> = {
  pending: ["รออนุมัติ", "bg-bib-soft text-ink"],
  confirmed: ["ยืนยันแล้ว", "bg-track-soft text-track-2"],
  cancelled: ["ยกเลิกเอง", "bg-bone-2 text-smoke"],
  cancelled_late: ["ยกเลิกกระชั้น", "bg-danger-soft text-danger"],
  rejected: ["ไม่รับ", "bg-bone-2 text-smoke"],
};
export const stLabel = (s: { code: string | null; name: string }) => `${s.code ? `${s.code} · ` : ""}${s.name}`;

export function VolunteersBoard({ eventId, slug, url, published, isOrganizer, initial, stations }: { eventId: number; slug: string; url: string; published: boolean; isOrganizer: boolean; initial: Data; stations: Station[] }) {
  const base = `/api/v1/ops/events/${eventId}/volunteers`;
  const [data, setData] = useState(initial);
  const [filter, setFilter] = useState<"pending" | "confirmed" | "other">(initial.applications.some((a) => a.status === "pending") ? "pending" : "confirmed");
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const say = (kind: "ok" | "err", text: string) => {
    setMsg({ kind, text });
    window.setTimeout(() => setMsg((m) => (m?.text === text ? null : m)), 5000);
  };
  const reload = async () => setData(await call<Data>("GET", base));
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      await reload();
      if (ok) say("ok", ok);
    } catch (e) {
      say("err", e instanceof Error ? e.message : "ไม่สำเร็จ");
    }
  };
  const st = useMemo(() => new Map(stations.map((s) => [s.id, s])), [stations]);
  const count = (f: typeof filter) => data.applications.filter((a) => (f === "other" ? !["pending", "confirmed"].includes(a.status) : a.status === f)).length;
  const list = data.applications.filter((a) => (filter === "other" ? !["pending", "confirmed"].includes(a.status) : a.status === filter));
  const S = data.settings;
  const unpaid = data.applications.filter((a) => a.status === "confirmed" && !a.paidAt).length;

  return (
    <div className="space-y-4">
      {isOrganizer ? (
        <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">รับสมัครอาสาด้วยบัญชี RunKup</h2>
            <label className="flex items-center gap-2 font-semibold">
              <input type="checkbox" checked={S.open} onChange={(e) => run(() => call("PUT", base, { open: e.target.checked }), e.target.checked ? "เปิดรับอาสาแล้ว" : "ปิดรับอาสาแล้ว")} className="h-5 w-5 accent-track" />
              เปิดรับ
            </label>
          </div>
          {S.open ? (
            <p className="mt-1 text-sm">
              ลิงก์สมัคร{" "}
              <Link href={`/e/${slug}/volunteer`} className="break-all font-mono underline">
                {url}
              </Link>
              {!published ? <span className="block text-danger">งานยังไม่เผยแพร่ หน้าสมัครจะเปิดเมื่อเผยแพร่งานแล้ว</span> : null}
            </p>
          ) : null}
          <form
            className="mt-3 grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const pay = String(f.get("pay") || "").trim();
              run(() => call("PUT", base, { auto: f.get("auto") === "on", cancelHours: Number(f.get("cancelHours")) || 0, info: String(f.get("info") || "") || null, pay: pay ? Number(pay) : null }), "บันทึกการตั้งค่าแล้ว");
            }}
          >
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input name="auto" type="checkbox" defaultChecked={S.auto} className="h-4 w-4 accent-track" />
              อนุมัติอัตโนมัติ ลงตำแหน่งแรกที่ผู้สมัครเลือกและยังว่าง (เฉพาะอาสาที่รับเข้าคลังแล้ว ครั้งแรกยังต้องยืนยันเอง)
            </label>
            <label className="text-sm">
              ยกเลิกได้ก่อนเวลารายงานตัว (ชั่วโมง)
              <input name="cancelHours" type="number" min={0} max={720} defaultValue={S.cancelHours} className="mt-1 h-10 w-full rounded-lg border border-bone-2 bg-surface px-2" />
            </label>
            <label className="text-sm">
              ค่าตอบแทนต่อคน (บาท) เว้นว่าง = ไม่มี
              <input name="pay" type="number" min={0} defaultValue={S.pay ?? ""} className="mt-1 h-10 w-full rounded-lg border border-bone-2 bg-surface px-2" />
            </label>
            <label className="text-sm sm:col-span-2">
              รายละเอียดสำหรับผู้สมัคร (สิ่งที่จะได้รับ จุดนัด การแต่งกาย)
              <textarea name="info" defaultValue={S.info ?? ""} rows={3} maxLength={2000} className="mt-1 w-full rounded-lg border border-bone-2 bg-surface p-2" />
            </label>
            <div className="sm:col-span-2">
              <button type="submit" className="h-10 rounded-full bg-navy px-5 text-sm font-semibold text-[#f3f2ec]">
                บันทึก
              </button>
            </div>
          </form>
          <div className="mt-4">
            <h3 className="font-semibold">ตำแหน่งที่เปิดรับ</h3>
            {data.positions.length ? (
              <ul className="mt-1 flex flex-wrap gap-2 text-sm">
                {data.positions.map((p) => (
                  <li key={p.id} className="rounded-full bg-surface-2 px-3 py-1">
                    {stLabel(p)} <span className={p.taken >= p.needCount ? "text-track" : "text-smoke"}>{p.taken}/{p.needCount}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-smoke">ยังไม่มี ติ๊ก &quot;เปิดรับอาสา&quot; ที่จุดในหน้าจุดประจำการ</p>
            )}
            <Link href={`/ops/${eventId}/stations`} className="mt-1 inline-block text-sm font-semibold underline">
              เลือกจุดที่เปิดรับ
            </Link>
          </div>
        </section>
      ) : null}

      {isOrganizer ? <TeamsPanel eventId={eventId} initialCode={initial.teamInvite ?? null} teams={data.teams ?? []} onChange={reload} /> : null}

      {isOrganizer ? <FromPool base={base} stations={stations} onAdded={() => run(async () => {}, "เพิ่มลงจุดแล้ว แจ้งอาสาทาง LINE/อีเมลแล้ว")} /> : null}

      <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-lg font-bold">ใบสมัคร</h2>
          {(["pending", "confirmed", "other"] as const).map((f) => (
            <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f} className={`h-9 rounded-full px-3 text-sm font-semibold ${filter === f ? "bg-navy text-[#f3f2ec]" : "border border-bone-2"}`}>
              {f === "pending" ? "รออนุมัติ" : f === "confirmed" ? "ยืนยันแล้ว" : "ยกเลิก/ไม่รับ"} {count(f)}
            </button>
          ))}
        </div>
        {isOrganizer && filter === "confirmed" && unpaid && S.pay ? <p className="mt-2 text-sm text-smoke">ยังไม่ได้จ่าย {unpaid} คน</p> : null}
        {msg ? (
          <p role={msg.kind === "err" ? "alert" : "status"} className={`mt-2 text-sm ${msg.kind === "err" ? "text-danger" : "text-track"}`}>
            {msg.text}
          </p>
        ) : null}
        {list.length ? (
          <ul className="mt-3 divide-y divide-bone-2">
            {list.map((a) => (
              <Row key={a.id} a={a} st={st} base={base} isOrganizer={isOrganizer} defaultPay={S.pay} run={run} />
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-smoke">ไม่มีรายการ</p>
        )}
      </section>
    </div>
  );
}

export function Row({ a, st, base, isOrganizer, defaultPay, run }: { a: App; st: Map<number, Station>; base: string; isOrganizer: boolean; defaultPay: number | null; run: (fn: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const [pick, setPick] = useState<number>(a.prefs[0] ?? 0);
  const [s, tone] = STATUS[a.status] ?? [a.status, "bg-bone-2"];
  const S = a.stats;
  const station = a.stationId ? st.get(a.stationId) : null;
  const manage = isOrganizer && (a.canManage ?? true);
  return (
    <li className="py-3">
      <div className="flex items-start gap-3">
        {a.runner.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={a.runner.avatarUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
        ) : (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-2 font-bold" aria-hidden="true">
            {a.runner.nickname.slice(0, 1)}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2">
            <Link href={`/@${a.runner.handle}`} className="font-semibold underline-offset-2 hover:underline">
              {a.runner.name}
            </Link>
            <span className="text-sm text-smoke">({a.runner.nickname})</span>
            <span className={`rounded px-2 py-0.5 text-xs font-semibold ${tone}`}>{s}</span>
            {a.teamName ? <span className="rounded bg-surface-2 px-2 py-0.5 text-xs font-semibold text-sky-ink">{a.teamName}</span> : null}
            {a.pool ? (
              <span className={`rounded px-2 py-0.5 text-xs font-semibold ${a.pool.status === "approved" ? "bg-surface-2 text-sky-ink" : a.pool.status === "rejected" ? "bg-danger-soft text-danger" : "bg-surface-2 text-smoke"}`}>
                {a.pool.status === "approved" ? "ในคลังแล้ว" : a.pool.status === "rejected" ? "ไม่รับเข้าคลัง" : "ครั้งแรก"}
                {a.pool.tags ? ` · ${a.pool.tags}` : ""}
              </span>
            ) : null}
          </div>
          <p className="text-sm text-ink-2">
            {a.runner.phone ? (
              <a href={`tel:${a.runner.phone}`} className="underline">
                {a.runner.phone}
              </a>
            ) : null}{" "}
            · มาช่วย {S.came} งาน{S.came ? ` (ตรงเวลา ${S.onTime})` : ""}
            {S.cancelledLate || S.noShow ? <span className="text-danger"> · ยกเลิกกระชั้น {S.cancelledLate} ไม่มา {S.noShow}</span> : null}
          </p>
          {a.status === "pending" ? <p className="text-sm">เลือก: {a.prefs.map((id, i) => `${i + 1}. ${st.get(id) ? stLabel(st.get(id)!) : "?"}`).join(" · ")}</p> : null}
          {station ? <p className="text-sm">จุด: {stLabel(station)}{a.crewStatus && a.crewStatus !== "confirmed" ? ` · ${a.crewStatus === "checked_in" ? "เช็กอินแล้ว" : a.crewStatus === "done" ? "เช็กเอาต์แล้ว" : a.crewStatus}` : ""}</p> : null}
          {a.note ? <p className="text-sm text-ink-2">“{a.note}”</p> : null}
          {a.cancelReason ? <p className="text-sm text-smoke">เหตุผล: {a.cancelReason}</p> : null}

          {a.teamName && !a.canManage ? <p className="text-sm text-sky-ink">ดูแลโดย {a.teamName} (ทีมจัดการใบสมัคร ค่าตอบแทน และคะแนนเอง)</p> : null}
          {manage && a.status === "pending" ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <select value={pick} onChange={(e) => setPick(Number(e.target.value))} aria-label="ลงจุด" className="h-10 max-w-full rounded-lg border border-bone-2 bg-surface px-2 text-sm">
                {[...a.prefs.map((id) => st.get(id)).filter(Boolean), ...[...st.values()].filter((x) => !a.prefs.includes(x.id))].map((x) => (
                  <option key={x!.id} value={x!.id}>
                    {a.prefs.includes(x!.id) ? `${a.prefs.indexOf(x!.id) + 1}. ` : ""}
                    {stLabel(x!)}
                  </option>
                ))}
              </select>
              <button type="button" onClick={() => run(() => call("PATCH", `${base}/${a.id}`, { action: "approve", stationId: pick }), `ยืนยัน ${a.runner.nickname} แล้ว`)} className="h-10 rounded-full bg-track px-4 text-sm font-semibold text-primary-fg">
                ยืนยันลงจุดนี้
              </button>
              <button
                type="button"
                onClick={() => {
                  const reason = prompt(`ไม่รับ ${a.runner.name}? เหตุผล (ส่งให้ผู้สมัคร ไม่บังคับ)`, "");
                  if (reason !== null) void run(() => call("PATCH", `${base}/${a.id}`, { action: "reject", reason: reason || null }), "บันทึกแล้ว");
                }}
                className="h-10 rounded-full border border-bone-2 px-4 text-sm font-semibold"
              >
                ไม่รับ
              </button>
            </div>
          ) : null}

          {manage && a.status === "confirmed" ? (
            <div className="mt-2 rounded-xl bg-surface-2 p-3 text-sm">
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex items-center gap-1" role="group" aria-label="คะแนน (อาสาไม่เห็น)">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} type="button" aria-label={`${n} ดาว`} aria-pressed={a.score === n} onClick={() => run(() => call("PATCH", `${base}/${a.id}`, { action: "rate", score: a.score === n ? null : n }))} className={`text-xl leading-none ${(a.score ?? 0) >= n ? "text-bib-ink" : "text-smoke/50"}`}>
                      ★
                    </button>
                  ))}
                  <span className="ml-1 text-xs text-smoke">อาสาไม่เห็น</span>
                </span>
                <label className="flex items-center gap-1">
                  ค่าตอบแทน
                  <input
                    type="number"
                    min={0}
                    defaultValue={a.payAmount ?? defaultPay ?? ""}
                    onBlur={(e) => {
                      const v = e.target.value.trim() === "" ? null : Number(e.target.value);
                      if (v !== (a.payAmount ?? null)) void run(() => call("PATCH", `${base}/${a.id}`, { action: "rate", payAmount: v }));
                    }}
                    className="h-9 w-24 rounded-lg border border-bone-2 bg-surface px-2 text-right"
                  />
                  บาท
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={Boolean(a.paidAt)} onChange={(e) => run(() => call("PATCH", `${base}/${a.id}`, { action: "rate", paid: e.target.checked, ...(a.payAmount == null && defaultPay ? { payAmount: defaultPay } : {}) }))} className="h-4 w-4 accent-track" />
                  จ่ายแล้ว
                </label>
                <label className="cursor-pointer font-semibold underline">
                  {a.slipUrl ? "เปลี่ยนสลิป" : "แนบสลิป"}
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const fd = new FormData();
                      fd.append("slip", f);
                      void run(async () => {
                        const r = await fetch(`${base}/${a.id}`, { method: "POST", body: fd });
                        if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: { message: string } } | null)?.error?.message ?? "อัปโหลดไม่สำเร็จ");
                      }, "แนบสลิปแล้ว อาสาเปิดดูได้ในงานอาสาของฉัน");
                    }}
                  />
                </label>
                {a.slipUrl ? (
                  <a href={a.slipUrl} target="_blank" rel="noreferrer" className="underline">
                    ดูสลิป
                  </a>
                ) : null}
              </div>
              {a.bank && (a.bank.account || a.bank.qrUrl) ? (
                <p className="mt-2">
                  โอนเข้า {a.bank.name ?? ""} <span className="font-mono">{a.bank.account ?? ""}</span> {a.bank.holder ?? ""}
                  {a.bank.qrUrl ? (
                    <>
                      {" "}
                      ·{" "}
                      <a href={a.bank.qrUrl} target="_blank" rel="noreferrer" className="underline">
                        QR รับเงิน
                      </a>
                    </>
                  ) : null}
                </p>
              ) : (
                <p className="mt-2 text-smoke">อาสายังไม่ได้ใส่บัญชีรับเงิน</p>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </li>
  );
}

type Cand = { runnerId: number; name: string; nickname: string; tags: string[]; stats: { events: number; came: number; bad: number; avgScore: number | null } };

// เพิ่มอาสาจากคลัง (รับเข้าคลังแล้ว) ลงจุดในงานนี้ได้ทันที
export function FromPool({ base, stations, onAdded, poolHref = "/ops/pool" }: { base: string; stations: Station[]; onAdded: () => void; poolHref?: string }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Cand[] | null>(null);
  const [q, setQ] = useState("");
  const [pick, setPick] = useState<Record<number, number>>({});
  const [err, setErr] = useState<string | null>(null);
  const load = async () => {
    setErr(null);
    try {
      setList((await call<{ candidates: Cand[] }>("GET", `${base}/pool`)).candidates);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ");
    }
  };
  const shown = (list ?? []).filter((c) => !q || `${c.name} ${c.nickname} ${c.tags.join(" ")}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">เพิ่มจากคลังอาสา</h2>
          <p className="text-sm text-ink-2">อาสาที่เคยช่วยงานของคุณและรับเข้าคลังแล้ว ลงจุดได้เลยไม่ต้องรอสมัคร</p>
        </div>
        <div className="flex gap-2">
          <Link href={poolHref} className="inline-flex h-9 items-center rounded-full border border-bone-2 px-3 text-sm font-semibold">
            จัดการคลัง
          </Link>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => {
              setOpen((x) => !x);
              if (!list) void load();
            }}
            className="h-9 rounded-full bg-navy px-3 text-sm font-semibold text-[#f3f2ec]"
          >
            {open ? "ซ่อน" : "เลือกจากคลัง"}
          </button>
        </div>
      </div>
      {open ? (
        <div className="mt-3">
          {err ? (
            <p role="alert" className="text-sm text-danger">
              {err}
            </p>
          ) : null}
          {list === null ? (
            <p className="text-sm text-smoke">กำลังโหลด…</p>
          ) : list.length === 0 ? (
            <p className="text-sm text-smoke">ยังไม่มีอาสาในคลังที่ว่างสำหรับงานนี้ อาสาจะเข้าคลังเมื่อคุณยืนยันใบสมัครครั้งแรก</p>
          ) : (
            <>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นชื่อหรือแท็ก" aria-label="ค้นอาสาในคลัง" className="h-10 w-full rounded-lg border border-bone-2 bg-surface px-3" />
              <ul className="mt-2 divide-y divide-bone-2">
                {shown.map((c) => (
                  <li key={c.runnerId} className="flex flex-wrap items-center gap-2 py-2">
                    <span className="min-w-0 flex-1">
                      <b>{c.name}</b> <span className="text-sm text-smoke">({c.nickname})</span>
                      <span className="block text-xs text-smoke">
                        มาช่วย {c.stats.came}/{c.stats.events} งาน{c.stats.avgScore != null ? ` · คะแนน ${c.stats.avgScore}` : ""}
                        {c.stats.bad ? ` · ยกเลิกกระชั้น/ไม่มา ${c.stats.bad}` : ""}
                        {c.tags.length ? ` · ${c.tags.join(", ")}` : ""}
                      </span>
                    </span>
                    <select value={pick[c.runnerId] ?? ""} onChange={(e) => setPick((x) => ({ ...x, [c.runnerId]: Number(e.target.value) }))} aria-label={`จุดของ ${c.name}`} className="h-9 max-w-[220px] rounded-lg border border-bone-2 bg-surface px-2 text-sm">
                      <option value="">เลือกจุด…</option>
                      {stations.map((s) => (
                        <option key={s.id} value={s.id}>
                          {stLabel(s)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!pick[c.runnerId]}
                      onClick={async () => {
                        setErr(null);
                        try {
                          await call("POST", `${base}/pool`, { runnerId: c.runnerId, stationId: pick[c.runnerId] });
                          setList((xs) => (xs ?? []).filter((x) => x.runnerId !== c.runnerId));
                          onAdded();
                        } catch (e) {
                          setErr(e instanceof Error ? e.message : "ไม่สำเร็จ");
                        }
                      }}
                      className="h-9 rounded-full bg-track px-3 text-sm font-semibold text-primary-fg disabled:opacity-40"
                    >
                      ลงจุด
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}

// ทีมอาสาแยกหน่วย: ผู้จัดออกรหัสเชิญ ทีมใส่รหัสเพื่อผูกเข้างาน แล้วใบสมัครอาสาของงานจะไปที่ทีม
function TeamsPanel({ eventId, initialCode, teams, onChange }: { eventId: number; initialCode: string | null; teams: Team[]; onChange: () => Promise<void> }) {
  const [code, setCode] = useState(initialCode);
  const [err, setErr] = useState<string | null>(null);
  const base = `/api/v1/ops/events/${eventId}`;
  const act = async (fn: () => Promise<void>) => {
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "ไม่สำเร็จ");
    }
  };
  return (
    <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-4">
      <h2 className="text-lg font-bold">ทีมอาสา</h2>
      <p className="text-sm text-ink-2">ให้ทีมอาสาภายนอกดูแลอาสาของงานนี้แทน ส่งรหัสเชิญให้หัวหน้าทีม ทีมจะรับสมัคร ยืนยัน และจ่ายค่าตอบแทนเอง คุณเห็นรายชื่อ เบอร์ จุด และสถานะเช็กอิน แต่ไม่เห็นบัญชี ค่าตอบแทน หรือคลังอาสาของทีม</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {code ? (
          <>
            <span className="rounded-xl bg-surface-2 px-4 py-2 font-mono text-2xl font-bold tracking-[0.3em]" aria-label={`รหัสเชิญ ${code.split("").join(" ")}`}>
              {code}
            </span>
            <button type="button" onClick={() => navigator.clipboard?.writeText(code).catch(() => {})} className="h-9 rounded-full border border-bone-2 px-3 text-sm font-semibold">
              คัดลอก
            </button>
            <button
              type="button"
              onClick={() =>
                act(async () => {
                  if (!confirm("ยกเลิกรหัสเชิญ? ทีมที่ผูกแล้วยังอยู่ แต่ใช้รหัสนี้ผูกเพิ่มไม่ได้")) return;
                  await call("DELETE", `${base}/team-invite`);
                  setCode(null);
                })
              }
              className="h-9 rounded-full border border-bone-2 px-3 text-sm font-semibold text-danger"
            >
              ยกเลิกรหัส
            </button>
          </>
        ) : (
          <button type="button" onClick={() => act(async () => setCode((await call<{ code: string }>("POST", `${base}/team-invite`)).code))} className="h-10 rounded-full bg-navy px-4 text-sm font-semibold text-[#f3f2ec]">
            ออกรหัสเชิญทีมอาสา
          </button>
        )}
      </div>
      {err ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {err}
        </p>
      ) : null}
      {teams.length ? (
        <ul className="mt-3 divide-y divide-bone-2">
          {teams.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="min-w-0 flex-1">
                <b>{t.name}</b>
                {t.about ? <span className="block text-xs text-smoke">{t.about}</span> : null}
              </span>
              <button
                type="button"
                onClick={() =>
                  act(async () => {
                    if (!confirm(`ยกเลิกการผูก ${t.name}? อาสาที่ทีมลงจุดแล้วยังอยู่ในงาน แต่ทีมจะจัดการต่อไม่ได้`)) return;
                    await call("DELETE", `${base}/teams/${t.id}`);
                    await onChange();
                  })
                }
                className="h-9 rounded-full border border-bone-2 px-3 text-sm font-semibold"
              >
                ยกเลิกการผูก
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-smoke">ยังไม่มีทีมผูกกับงานนี้ ใบสมัครอาสาจะมาที่คุณโดยตรง</p>
      )}
    </section>
  );
}
