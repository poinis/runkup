"use client";

import { useMemo, useRef, useState } from "react";
import { STATION_KINDS, type StationKind } from "@/lib/ops-stations";

type Team = { key: string; name: string; color: string };
type Crew = { id: number; name: string; rank: string | null; unit: string | null; phone: string | null; team: string; role: string; note: string | null; stationId: number | null; status: string; source: string };
type Station = { id: number; code: string | null; name: string; kind: string; team: string; needCount: number; kmMark: number | null };
type Report = { added: number; updated: number; skipped: number; unmatched: { name: string; point: string }[]; sheets: { name: string; rows?: number; error?: string }[] };

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const j = (await res.json().catch(() => null)) as { data?: T; error?: { message: string } } | null;
  if (!res.ok || !j?.data) throw new Error(j?.error?.message ?? "ไม่สำเร็จ");
  return j.data;
}
const stLabel = (s: Station) => `${s.code ? `${s.code} · ` : ""}${s.name}${s.kmMark != null && !s.name.includes("กม.") ? ` (กม. ${s.kmMark})` : ""}`;

export function CrewBoard({ eventId, canEdit, initialCrew, initialTeams, stations }: { eventId: number; canEdit: boolean; initialCrew: Crew[]; initialTeams: Team[]; stations: Station[] }) {
  const base = `/api/v1/ops/events/${eventId}`;
  const [crew, setCrew] = useState(initialCrew);
  const [teams, setTeams] = useState(initialTeams);
  const [team, setTeam] = useState("");
  const [q, setQ] = useState("");
  const [onlyFree, setOnlyFree] = useState(false);
  const [station, setStation] = useState<number | null>(null);
  const [panel, setPanel] = useState<"" | "import" | "add" | "teams">("");
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const say = (kind: "ok" | "err", text: string) => {
    setMsg({ kind, text });
    window.setTimeout(() => setMsg((m) => (m?.text === text ? null : m)), 4000);
  };
  const teamOf = (k: string) => teams.find((t) => t.key === k) ?? { key: k, name: k, color: "#64748b" };
  const sortedStations = useMemo(() => [...stations].sort((a, b) => (a.kmMark ?? 999) - (b.kmMark ?? 999) || a.id - b.id), [stations]);
  const have = useMemo(() => {
    const m = new Map<number, number>();
    for (const c of crew) if (c.stationId) m.set(c.stationId, (m.get(c.stationId) ?? 0) + 1);
    return m;
  }, [crew]);

  async function reload() {
    const r = await call<{ crew: Crew[]; teams: Team[] }>("GET", `${base}/crew`);
    setCrew(r.crew);
    setTeams(r.teams);
  }
  async function patch(id: number, p: Partial<Crew>) {
    try {
      const r = await call<{ crew: Crew }>("PATCH", `${base}/crew/${id}`, p);
      setCrew((xs) => xs.map((c) => (c.id === id ? r.crew : c)));
    } catch (e) {
      say("err", e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");
    }
  }
  async function remove(c: Crew) {
    if (!confirm(`ลบ ${c.name} ออกจากงานนี้?`)) return;
    try {
      await call("DELETE", `${base}/crew/${c.id}`);
      setCrew((xs) => xs.filter((x) => x.id !== c.id));
    } catch (e) {
      say("err", e instanceof Error ? e.message : "ลบไม่สำเร็จ");
    }
  }

  const list = crew.filter(
    (c) => (!team || c.team === team) && (!onlyFree || !c.stationId) && (station == null || c.stationId === station) && (!q || `${c.name} ${c.rank ?? ""} ${c.unit ?? ""} ${c.phone ?? ""}`.toLowerCase().includes(q.toLowerCase())),
  );
  const assigned = crew.filter((c) => c.stationId).length;
  const need = stations.reduce((n, s) => n + s.needCount, 0);

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-sm text-smoke tabular-nums">
            {crew.length} คน · ลงจุดแล้ว {assigned} · ต้องการทั้งหมด {need}
          </p>
          {canEdit ? (
            <>
              <PanelBtn on={panel === "import"} onClick={() => setPanel(panel === "import" ? "" : "import")}>
                นำเข้า Excel/CSV
              </PanelBtn>
              <PanelBtn on={panel === "add"} onClick={() => setPanel(panel === "add" ? "" : "add")}>
                + เพิ่มคน
              </PanelBtn>
              <PanelBtn on={panel === "teams"} onClick={() => setPanel(panel === "teams" ? "" : "teams")}>
                จัดการฝ่าย
              </PanelBtn>
            </>
          ) : null}
          <a href={`${base}/crew/export`} className="inline-flex h-9 items-center rounded-full border border-bone-2 bg-surface px-3 text-sm font-semibold">
            ส่งออก CSV
          </a>
        </div>
        {msg ? (
          <p role={msg.kind === "err" ? "alert" : "status"} className={`rounded-lg px-3 py-2 text-sm ${msg.kind === "err" ? "bg-danger-soft text-danger" : "bg-lime-soft text-lime-ink"}`}>
            {msg.text}
          </p>
        ) : null}

        {panel === "import" ? <ImportPanel base={base} teams={teams} onDone={async (r) => { await reload(); say("ok", `นำเข้าแล้ว: เพิ่ม ${r.added} อัปเดต ${r.updated}${r.unmatched.length ? ` · หาจุดไม่เจอ ${r.unmatched.length} คน` : ""}`); }} /> : null}
        {panel === "add" ? <AddPanel base={base} teams={teams} stations={sortedStations} onAdded={(c) => { setCrew((xs) => [...xs, c]); say("ok", `เพิ่ม ${c.name} แล้ว`); }} onError={(t) => say("err", t)} /> : null}
        {panel === "teams" ? <TeamsPanel base={base} teams={teams} onSaved={(t) => { setTeams(t); say("ok", "บันทึกฝ่ายแล้ว"); }} onError={(t) => say("err", t)} /> : null}

        <div className="flex flex-wrap items-center gap-1.5">
          {[{ key: "", name: "ทุกฝ่าย", color: "" }, ...teams].map((t) => (
            <button key={t.key} type="button" aria-pressed={team === t.key} onClick={() => setTeam(t.key)} className={`rounded-full px-3 py-1 text-xs font-semibold ${team === t.key ? "bg-navy text-[#f3f2ec]" : "bg-surface-2 text-ink"}`}>
              {t.name}
              <span className="ml-1 tabular-nums opacity-70">{t.key ? crew.filter((c) => c.team === t.key).length : crew.length}</span>
            </button>
          ))}
          <label className="ml-1 flex items-center gap-1.5 text-xs">
            <input type="checkbox" checked={onlyFree} onChange={(e) => setOnlyFree(e.target.checked)} className="accent-track" />
            ยังไม่ลงจุด
          </label>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นชื่อ เบอร์ หน่วย" aria-label="ค้นหารายชื่อ" className="ml-auto h-9 w-40 rounded-full border border-bone-2 bg-surface px-3 text-sm" />
        </div>
        {station != null ? (
          <p className="text-sm">
            แสดงเฉพาะจุด <b>{stLabel(stations.find((s) => s.id === station)!)}</b>{" "}
            <button type="button" onClick={() => setStation(null)} className="text-sky-ink underline">
              ดูทั้งหมด
            </button>
          </p>
        ) : null}

        {list.length === 0 ? (
          <p className="rounded-[var(--radius-card)] border border-dashed border-ink/30 p-6 text-center text-sm text-smoke">{crew.length ? "ไม่มีรายชื่อตามตัวกรอง" : canEdit ? "ยังไม่มีทีมงาน นำเข้าไฟล์ Excel/CSV หรือเพิ่มทีละคน" : "ยังไม่มีทีมงาน"}</p>
        ) : (
          <ul className="divide-y divide-bone-2 rounded-[var(--radius-card)] border border-bone-2 bg-surface">
            {list.map((c) => {
              const t = teamOf(c.team);
              return (
                <li key={c.id} className="grid gap-2 px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_150px_220px_auto] sm:items-center">
                  <div className="min-w-0">
                    <div className="truncate font-semibold">
                      {c.rank ? <span className="font-normal text-smoke">{c.rank} </span> : null}
                      {c.name}
                      {c.role === "lead" ? <span className="ml-1.5 rounded bg-bib-soft px-1.5 py-0.5 text-[11px] font-semibold text-bib-ink">หัวหน้าจุด</span> : null}
                    </div>
                    <div className="truncate text-xs text-smoke">
                      {[c.unit, c.phone].filter(Boolean).join(" · ") || "—"}
                    </div>
                  </div>
                  <select value={c.team} disabled={!canEdit} onChange={(e) => patch(c.id, { team: e.target.value })} aria-label={`ฝ่ายของ ${c.name}`} className="h-9 rounded-lg border-2 bg-surface px-2 text-sm disabled:opacity-80" style={{ borderColor: t.color }}>
                    {teams.map((x) => (
                      <option key={x.key} value={x.key}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                  <select value={c.stationId ?? ""} disabled={!canEdit} onChange={(e) => patch(c.id, { stationId: e.target.value ? Number(e.target.value) : null })} aria-label={`จุดของ ${c.name}`} className={`h-9 rounded-lg border border-bone-2 bg-surface px-2 text-sm disabled:opacity-80 ${c.stationId ? "" : "text-smoke"}`}>
                    <option value="">— ยังไม่ลงจุด —</option>
                    {sortedStations.map((s) => (
                      <option key={s.id} value={s.id}>
                        {stLabel(s)} [{have.get(s.id) ?? 0}/{s.needCount}]
                      </option>
                    ))}
                  </select>
                  {canEdit ? (
                    <button type="button" onClick={() => remove(c)} aria-label={`ลบ ${c.name}`} className="justify-self-end px-2 py-1 text-xs text-danger underline">
                      ลบ
                    </button>
                  ) : (
                    <span />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <aside className="lg:max-h-[calc(100dvh-12rem)] lg:overflow-y-auto">
        <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface">
          <h2 className="px-3 pt-3 font-bold">จุด · มี / ต้องการ</h2>
          {sortedStations.length === 0 ? (
            <p className="px-3 py-3 text-sm text-smoke">ยังไม่มีจุดประจำการ</p>
          ) : (
            <ul className="mt-2 divide-y divide-bone-2 border-t border-bone-2">
              {sortedStations.map((s) => {
                const n = have.get(s.id) ?? 0;
                const k = STATION_KINDS[(s.kind as StationKind) in STATION_KINDS ? (s.kind as StationKind) : "other"];
                return (
                  <li key={s.id}>
                    <button type="button" onClick={() => setStation(station === s.id ? null : s.id)} aria-pressed={station === s.id} className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm ${station === s.id ? "bg-lime-soft" : ""}`}>
                      <span aria-hidden="true">{k.icon}</span>
                      <span className="min-w-0 flex-1 truncate">{stLabel(s)}</span>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${n >= s.needCount ? "bg-lime text-navy" : n > 0 ? "bg-bib-soft text-bib-ink" : "bg-danger-soft text-danger"}`}>
                        {n}/{s.needCount}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </aside>
    </div>
  );
}

function PanelBtn({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-expanded={on} onClick={onClick} className={`h-9 rounded-full px-3 text-sm font-semibold ${on ? "bg-navy text-[#f3f2ec]" : "border border-bone-2 bg-surface"}`}>
      {children}
    </button>
  );
}

function ImportPanel({ base, teams, onDone }: { base: string; teams: Team[]; onDone: (r: Report) => Promise<void> }) {
  const [team, setTeam] = useState("volunteer");
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  async function go(f: File) {
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", f);
      fd.append("team", team);
      const res = await fetch(`${base}/crew/import`, { method: "POST", body: fd });
      const j = (await res.json()) as { data?: { report: Report }; error?: { message: string } };
      if (!res.ok || !j.data) throw new Error(j.error?.message ?? "นำเข้าไม่สำเร็จ");
      setReport(j.data.report);
      await onDone(j.data.report);
    } catch (e) {
      setError(e instanceof Error ? e.message : "นำเข้าไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-3 text-sm">
      <p className="text-ink-2">
        ไฟล์ .xlsx หรือ .csv แถวแรกเป็นหัวตาราง ระบบจับคอลัมน์ให้เอง: ชื่อ (หรือ ชื่อ + นามสกุล), ยศ, หน่วย/สังกัด, เบอร์, ฝ่าย, รหัสจุด หรือ ชื่อจุด, หมายเหตุ · คนเดิม (ชื่อ + เบอร์ตรงกัน) จะถูกอัปเดตไม่ซ้ำ
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5">
          ฝ่ายตั้งต้น
          <select value={team} onChange={(e) => setTeam(e.target.value)} className="h-9 rounded-lg border border-bone-2 bg-surface px-2">
            {teams.map((t) => (
              <option key={t.key} value={t.key}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" disabled={busy} onClick={() => ref.current?.click()} className="h-9 rounded-full bg-lime px-4 font-semibold text-navy disabled:opacity-50">
          {busy ? "กำลังนำเข้า…" : "เลือกไฟล์"}
        </button>
        <input ref={ref} type="file" accept=".xlsx,.csv,text/csv" className="hidden" aria-label="ไฟล์รายชื่อ" onChange={(e) => { const f = e.target.files?.[0]; if (f) void go(f); e.target.value = ""; }} />
      </div>
      {error ? <p role="alert" className="mt-2 text-danger">{error}</p> : null}
      {report ? (
        <div role="status" className="mt-2 rounded-lg bg-surface-2 p-2">
          เพิ่ม {report.added} · อัปเดต {report.updated} · ข้าม {report.skipped}
          {report.sheets.filter((s) => s.error).map((s) => (
            <div key={s.name} className="text-danger">ชีต {s.name}: {s.error}</div>
          ))}
          {report.unmatched.length ? (
            <details className="mt-1">
              <summary className="cursor-pointer font-semibold">หาจุดไม่เจอ {report.unmatched.length} คน (ลงจุดเองภายหลัง)</summary>
              <ul className="mt-1 text-ink-2">
                {report.unmatched.slice(0, 50).map((u, i) => (
                  <li key={i}>
                    {u.name}: {u.point}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function AddPanel({ base, teams, stations, onAdded, onError }: { base: string; teams: Team[]; stations: Station[]; onAdded: (c: Crew) => void; onError: (t: string) => void }) {
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const v = (n: string) => String(f.get(n) ?? "").trim();
    setBusy(true);
    try {
      const r = await call<{ crew: Crew }>("POST", `${base}/crew`, { name: v("name"), rank: v("rank") || null, unit: v("unit") || null, phone: v("phone") || null, team: v("team"), stationId: v("stationId") ? Number(v("stationId")) : null, role: f.get("lead") === "on" ? "lead" : "staff" });
      onAdded(r.crew);
      form.reset();
      (form.elements.namedItem("name") as HTMLInputElement | null)?.focus();
    } catch (err) {
      onError(err instanceof Error ? err.message : "เพิ่มไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }
  const inp = "h-9 w-full rounded-lg border border-bone-2 bg-surface px-2 text-sm";
  return (
    <form onSubmit={submit} className="grid grid-cols-2 gap-2 rounded-[var(--radius-card)] border border-bone-2 bg-surface p-3 text-sm sm:grid-cols-4">
      <label className="col-span-2">
        <span className="text-xs text-smoke">ชื่อ-นามสกุล</span>
        <input name="name" required maxLength={120} className={inp} />
      </label>
      <label>
        <span className="text-xs text-smoke">ยศ / ตำแหน่ง</span>
        <input name="rank" maxLength={60} className={inp} />
      </label>
      <label>
        <span className="text-xs text-smoke">เบอร์</span>
        <input name="phone" inputMode="tel" maxLength={30} className={inp} />
      </label>
      <label className="col-span-2">
        <span className="text-xs text-smoke">หน่วย / สังกัด</span>
        <input name="unit" maxLength={120} className={inp} />
      </label>
      <label>
        <span className="text-xs text-smoke">ฝ่าย</span>
        <select name="team" defaultValue="volunteer" className={inp}>
          {teams.map((t) => (
            <option key={t.key} value={t.key}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="text-xs text-smoke">จุด</span>
        <select name="stationId" defaultValue="" className={inp}>
          <option value="">— ยังไม่ลงจุด —</option>
          {stations.map((s) => (
            <option key={s.id} value={s.id}>
              {stLabel(s)}
            </option>
          ))}
        </select>
      </label>
      <label className="col-span-2 flex items-center gap-2 sm:col-span-3">
        <input name="lead" type="checkbox" className="accent-track" />
        หัวหน้าจุด
      </label>
      <button type="submit" disabled={busy} className="h-9 rounded-full bg-lime px-4 font-semibold text-navy disabled:opacity-50">
        {busy ? "กำลังเพิ่ม…" : "เพิ่ม"}
      </button>
    </form>
  );
}

function TeamsPanel({ base, teams, onSaved, onError }: { base: string; teams: Team[]; onSaved: (t: Team[]) => void; onError: (t: string) => void }) {
  const [rows, setRows] = useState(teams);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      const r = await call<{ teams: Team[] }>("PUT", `${base}/teams`, { teams: rows.map((t) => ({ ...t, name: t.name.trim() })) });
      setRows(r.teams);
      onSaved(r.teams);
    } catch (e) {
      onError(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-3 text-sm">
      <ul className="space-y-1.5">
        {rows.map((t, i) => (
          <li key={t.key} className="flex items-center gap-2">
            <input type="color" value={t.color} onChange={(e) => setRows((xs) => xs.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))} aria-label={`สีของฝ่าย ${t.name}`} className="h-9 w-10 shrink-0 cursor-pointer rounded border border-bone-2 bg-surface" />
            <input value={t.name} maxLength={40} onChange={(e) => setRows((xs) => xs.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} aria-label="ชื่อฝ่าย" className="h-9 min-w-0 flex-1 rounded-lg border border-bone-2 bg-surface px-2" />
            {t.key === "volunteer" ? (
              <span className="w-10 text-center text-xs text-smoke" title="ใช้กับระบบรับสมัครอาสา">ล็อก</span>
            ) : (
              <button type="button" onClick={() => setRows((xs) => xs.filter((_, j) => j !== i))} className="w-10 py-1 text-xs text-danger underline">
                ลบ
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={() => setRows((xs) => [...xs, { key: `t${Date.now().toString(36)}`, name: "ฝ่ายใหม่", color: "#0f766e" }])} className="h-9 rounded-full border border-bone-2 px-3 font-semibold">
          + เพิ่มฝ่าย
        </button>
        <button type="button" onClick={save} disabled={busy} className="ml-auto h-9 rounded-full bg-lime px-4 font-semibold text-navy disabled:opacity-50">
          {busy ? "กำลังบันทึก…" : "บันทึกฝ่าย"}
        </button>
      </div>
    </section>
  );
}
