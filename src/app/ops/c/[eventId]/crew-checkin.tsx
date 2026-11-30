"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Station = { id: number; code: string | null; name: string; kind: string; lat: number; lng: number; radiusM: number; shiftStart: string | null; shiftEnd: string | null; note: string | null };
type Win = { date: string; open: string; close: string; isOpen: boolean; anytime: boolean };
type Person = { id: number; name: string; rank: string | null; role: string; status: string; bound: boolean; checkedInAt: string | null; result: string | null; checkedOutAt: string | null };
type Saved = { token: string; crewId: number | null };

const KINDS: [string, string, string][] = [
  ["injury", "🩹", "นักวิ่งบาดเจ็บ"],
  ["medical", "🚑", "หมดสติ / เจ็บป่วย"],
  ["traffic", "🚗", "จราจร / รถเข้าเส้นทาง"],
  ["supply", "📦", "ของหมด / ต้องการของ"],
  ["lost", "🧭", "หลงทาง / ของหาย"],
  ["other", "❗", "อื่นๆ"],
];

const store = {
  get<T>(k: string): T | null {
    try {
      const v = localStorage.getItem(k);
      return v ? (JSON.parse(v) as T) : null;
    } catch {
      return null;
    }
  },
  set(k: string, v: unknown) {
    try {
      if (v == null) localStorage.removeItem(k);
      else localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* โหมดส่วนตัว */
    }
  },
};
function deviceId(): string {
  let d = store.get<string>("rk_ops_device");
  if (!d) {
    d = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    store.set("rk_ops_device", d);
  }
  return d;
}

// ย่อรูปเป็น JPEG ≤1280px ก่อนส่ง (เน็ตหน้างานช้า)
async function shrink(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s);
    c.height = Math.round(bmp.height * s);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise<Blob>((res) => c.toBlob((b) => res(b ?? file), "image/jpeg", 0.82));
  } catch {
    return file;
  }
}

function gps(timeout = 15000): Promise<GeolocationPosition | null> {
  return new Promise((res) => {
    if (!navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition(res, () => res(null), { enableHighAccuracy: true, timeout, maximumAge: 10000 });
  });
}

async function post<T>(url: string, body: FormData | object): Promise<T> {
  const isForm = body instanceof FormData;
  const res = await fetch(url, { method: "POST", body: isForm ? body : JSON.stringify(body), headers: isForm ? undefined : { "content-type": "application/json" } });
  const j = (await res.json().catch(() => null)) as { data?: T; error?: { code: string; message: string } } | null;
  if (!res.ok || !j?.data) throw Object.assign(new Error(j?.error?.message ?? "ไม่สำเร็จ"), { code: j?.error?.code });
  return j.data;
}

const fmtT = (s: string | null) => (s ? new Date(s).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }) : "");

export function CrewCheckin({ eventId, title }: { eventId: number; title: string }) {
  const key = `rk_ops_${eventId}`;
  const [saved, setSaved] = useState<Saved | null>(null);
  const [station, setStation] = useState<Station | null>(null);
  const [win, setWin] = useState<Win | null>(null);
  const [crew, setCrew] = useState<Person[]>([]);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ kind: "ok" | "warn"; text: string } | null>(null);
  const [incident, setIncident] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const cam = useRef<HTMLInputElement>(null);

  const me = crew.find((c) => c.id === saved?.crewId) ?? null;

  const refresh = useCallback(
    async (token: string) => {
      const res = await fetch("/api/v1/ops/checkin/status", { headers: { "x-ops-token": token } });
      const j = (await res.json().catch(() => null)) as { data?: { station: Station; window: Win; crew: Person[] } } | null;
      if (!res.ok || !j?.data) {
        store.set(key, null);
        setSaved(null);
        setStation(null);
        return;
      }
      setStation(j.data.station);
      setWin(j.data.window);
      setCrew(j.data.crew);
    },
    [key],
  );

  useEffect(() => {
    // มาจากปุ่ม "เช็กอิน" ในงานอาสาของฉัน: #t=<token>&c=<crewId> → จำไว้แล้วล้าง hash
    const h = new URLSearchParams(window.location.hash.slice(1));
    const ht = h.get("t");
    if (ht) {
      store.set(key, { token: ht, crewId: Number(h.get("c")) || null } satisfies Saved);
      history.replaceState(null, "", window.location.pathname);
    }
    const s = store.get<Saved>(key);
    if (s?.token) {
      setSaved(s);
      void refresh(s.token);
    }
  }, [key, refresh]);
  useEffect(() => {
    if (!saved?.token) return;
    const t = window.setInterval(() => void refresh(saved.token), 30_000);
    return () => window.clearInterval(t);
  }, [saved?.token, refresh]);

  const keep = (s: Saved | null) => {
    setSaved(s);
    store.set(key, s);
  };

  async function enter(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy("login");
    try {
      const r = await post<{ token: string; station: Station; window: Win; crew: Person[] }>("/api/v1/ops/checkin/login", { eventId, code: code.trim() });
      keep({ token: r.token, crewId: null });
      setStation(r.station);
      setWin(r.window);
      setCrew(r.crew);
    } catch (err) {
      setError(err instanceof Error ? err.message : "เข้าไม่ได้");
    } finally {
      setBusy(null);
    }
  }

  async function doCheckin(file: File) {
    if (!saved || !me) return;
    setError(null);
    setDone(null);
    setBusy("checkin");
    try {
      const [img, pos] = await Promise.all([shrink(file), gps()]);
      if (!pos) throw new Error("ไม่ได้รับพิกัด GPS เปิดตำแหน่ง (Location) ให้เบราว์เซอร์แล้วลองใหม่");
      const fd = new FormData();
      fd.append("token", saved.token);
      fd.append("crewId", String(me.id));
      fd.append("lat", String(pos.coords.latitude));
      fd.append("lng", String(pos.coords.longitude));
      fd.append("accuracy", String(Math.round(pos.coords.accuracy)));
      fd.append("device", deviceId());
      fd.append("photo", img, "checkin.jpg");
      const r = await post<{ result: string; distanceM: number; radiusM: number }>("/api/v1/ops/checkin", fd);
      setDone(r.result === "ok" ? { kind: "ok", text: `เช็กอินแล้ว ห่างจุด ${r.distanceM} ม.` } : { kind: "warn", text: `บันทึกแล้ว แต่อยู่ห่างจุด ${r.distanceM} ม. (เกิน ${r.radiusM} ม.) รอผู้ควบคุมยืนยัน` });
      await refresh(saved.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "เช็กอินไม่สำเร็จ");
    } finally {
      setBusy(null);
    }
  }

  async function doCheckout(note?: string) {
    if (!saved || !me) return;
    setError(null);
    setDone(null);
    setBusy("checkout");
    try {
      const pos = await gps(8000);
      await post("/api/v1/ops/checkout", { token: saved.token, crewId: me.id, lat: pos?.coords.latitude ?? null, lng: pos?.coords.longitude ?? null, note: note ?? null });
      setReason(null);
      setDone({ kind: "ok", text: "เช็กเอาต์แล้ว ขอบคุณที่ช่วยงาน" });
      await refresh(saved.token);
    } catch (err) {
      if ((err as { code?: string }).code === "need_reason") setReason("");
      setError(err instanceof Error ? err.message : "เช็กเอาต์ไม่สำเร็จ");
    } finally {
      setBusy(null);
    }
  }

  const big = "flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-lg font-bold disabled:opacity-50";

  // ---------- ใส่รหัสจุด ----------
  if (!saved || !station)
    return (
      <form onSubmit={enter} className="space-y-4">
        <p className="text-sm text-smoke">{title}</p>
        <h1 className="text-3xl font-bold">เช็กอินทีมงาน</h1>
        <label className="block">
          <span className="text-sm font-semibold">รหัสจุดของคุณ</span>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            autoCapitalize="characters"
            autoComplete="off"
            inputMode="text"
            maxLength={10}
            placeholder="เช่น W1 หรือ 626"
            className="mt-1 h-16 w-full rounded-2xl border-2 border-ink/20 bg-surface px-4 text-center font-display text-3xl font-bold tracking-widest"
          />
        </label>
        {error ? <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p> : null}
        <button type="submit" disabled={!code.trim() || busy === "login"} className={`${big} bg-navy text-[#f3f2ec]`}>
          {busy === "login" ? "กำลังตรวจ…" : "เข้า"}
        </button>
        <p className="text-xs text-smoke">ขอรหัสจุดจากหัวหน้าทีม ระบบจะใช้ตำแหน่ง GPS และกล้องตอนเช็กอิน</p>
      </form>
    );

  const head = (
    <div className="rounded-2xl bg-navy px-4 py-3 text-[#f3f2ec]">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="font-display text-3xl font-bold leading-none">{station.code}</div>
          <div className="truncate text-sm opacity-90">{station.name}</div>
        </div>
        <button type="button" onClick={() => { keep(null); setStation(null); setCode(""); setDone(null); setError(null); }} className="shrink-0 rounded-full border border-white/40 px-3 py-1.5 text-xs font-semibold">
          เปลี่ยนจุด
        </button>
      </div>
      <div className="mt-1 text-xs opacity-80">
        {station.shiftStart ? `ประจำ ${station.shiftStart}–${station.shiftEnd ?? ""} · ` : ""}รัศมี {station.radiusM} ม.
        {win && !win.anytime ? ` · เช็กอินได้ ${win.open}–${win.close} น.` : win?.anytime ? " · โหมดซ้อม เช็กอินได้ทุกเวลา" : ""}
      </div>
      {station.note ? <div className="mt-1 text-sm">{station.note}</div> : null}
    </div>
  );

  // ---------- เลือกชื่อ ----------
  if (!me)
    return (
      <div className="space-y-3">
        {head}
        <h2 className="text-xl font-bold">แตะชื่อของคุณ</h2>
        {crew.length === 0 ? <p className="rounded-xl bg-surface-2 p-4 text-sm">ยังไม่มีรายชื่อที่จุดนี้ แจ้งหัวหน้าทีม</p> : null}
        <ul className="space-y-2">
          {crew.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => keep({ token: saved.token, crewId: c.id })} className="flex min-h-14 w-full items-center gap-3 rounded-2xl border-2 border-bone-2 bg-surface px-4 py-2 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-semibold">
                    {c.rank ? <span className="font-normal text-smoke">{c.rank} </span> : null}
                    {c.name}
                  </span>
                  {c.role === "lead" ? <span className="text-xs text-bib-ink">หัวหน้าจุด</span> : null}
                </span>
                <StatusChip p={c} />
              </button>
            </li>
          ))}
        </ul>
        <IncidentButton onOpen={() => setIncident(true)} />
        {incident ? <IncidentSheet token={saved.token} crewId={null} onClose={() => setIncident(false)} onSent={() => { setIncident(false); setDone({ kind: "ok", text: "ส่งแจ้งเหตุแล้ว ห้องควบคุมได้รับแล้ว" }); }} /> : null}
        {done ? <Banner d={done} /> : null}
      </div>
    );

  // ---------- คนที่เลือก ----------
  const checkedIn = Boolean(me.checkedInAt) && !me.checkedOutAt;
  return (
    <div className="space-y-3">
      {head}
      <div className="flex items-center justify-between rounded-2xl border-2 border-bone-2 bg-surface px-4 py-3">
        <div className="min-w-0">
          <div className="truncate text-xl font-bold">{me.name}</div>
          <StatusChip p={me} />
        </div>
        <button type="button" onClick={() => keep({ token: saved.token, crewId: null })} className="shrink-0 rounded-full border border-bone-2 px-3 py-1.5 text-xs font-semibold">
          ไม่ใช่ฉัน
        </button>
      </div>

      {done ? <Banner d={done} /> : null}
      {error ? <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p> : null}

      {!me.checkedInAt || me.checkedOutAt ? (
        <button type="button" disabled={busy !== null || (win ? !win.isOpen : false)} onClick={() => cam.current?.click()} className={`${big} bg-lime text-navy`}>
          📷 {busy === "checkin" ? "กำลังเช็กอิน…" : me.checkedOutAt ? "เช็กอินอีกครั้ง" : "ถ่ายรูปเช็กอิน"}
        </button>
      ) : null}
      {win && !win.isOpen && !checkedIn ? <p className="text-center text-sm text-smoke">เช็กอินได้วันที่ {win.date} เวลา {win.open}–{win.close} น.</p> : null}
      <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" aria-label="ถ่ายรูปเช็กอิน" onChange={(e) => { const f = e.target.files?.[0]; if (f) void doCheckin(f); e.target.value = ""; }} />

      {checkedIn ? (
        reason !== null ? (
          <form onSubmit={(e) => { e.preventDefault(); if (reason.trim()) void doCheckout(reason.trim()); }} className="space-y-2 rounded-2xl border-2 border-bib/50 bg-bib-soft p-3">
            <label className="block text-sm font-semibold">
              เหตุผลที่ออกก่อนเวลา
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={300} className="mt-1 w-full rounded-xl border border-bone-2 bg-surface px-3 py-2 text-base font-normal" />
            </label>
            <button type="submit" disabled={!reason.trim() || busy !== null} className={`${big} bg-navy text-[#f3f2ec]`}>
              ส่งและเช็กเอาต์
            </button>
          </form>
        ) : (
          <button type="button" disabled={busy !== null} onClick={() => void doCheckout()} className={`${big} border-2 border-navy bg-surface text-navy`}>
            {busy === "checkout" ? "กำลังเช็กเอาต์…" : "เลิกงาน (เช็กเอาต์)"}
          </button>
        )
      ) : null}

      <IncidentButton onOpen={() => setIncident(true)} />
      {incident ? <IncidentSheet token={saved.token} crewId={me.id} onClose={() => setIncident(false)} onSent={() => { setIncident(false); setDone({ kind: "ok", text: "ส่งแจ้งเหตุแล้ว ห้องควบคุมได้รับแล้ว" }); }} /> : null}
    </div>
  );
}

function StatusChip({ p }: { p: Person }) {
  if (p.checkedOutAt) return <span className="shrink-0 rounded-full bg-surface-2 px-2.5 py-1 text-xs font-semibold text-smoke">เลิกงาน {fmtT(p.checkedOutAt)}</span>;
  if (p.checkedInAt)
    return p.result === "outside" ? (
      <span className="shrink-0 rounded-full bg-bib-soft px-2.5 py-1 text-xs font-semibold text-bib-ink">รอยืนยัน {fmtT(p.checkedInAt)}</span>
    ) : (
      <span className="shrink-0 rounded-full bg-lime px-2.5 py-1 text-xs font-semibold text-navy">มาแล้ว {fmtT(p.checkedInAt)}</span>
    );
  return <span className="shrink-0 rounded-full bg-surface-2 px-2.5 py-1 text-xs font-semibold text-smoke">ยังไม่มา</span>;
}

function Banner({ d }: { d: { kind: "ok" | "warn"; text: string } }) {
  return (
    <p role="status" className={`rounded-xl px-4 py-3 text-base font-semibold ${d.kind === "ok" ? "bg-lime-soft text-lime-ink" : "bg-bib-soft text-bib-ink"}`}>
      {d.text}
    </p>
  );
}

function IncidentButton({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-danger-strong text-base font-bold text-white">
      🚨 แจ้งเหตุ
    </button>
  );
}

function IncidentSheet({ token, crewId, onClose, onSent }: { token: string; crewId: number | null; onClose: () => void; onSent: () => void }) {
  const [kind, setKind] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function send() {
    if (!kind) return;
    setBusy(true);
    setError(null);
    try {
      const [pos, img] = await Promise.all([gps(8000), photo ? shrink(photo) : Promise.resolve(null)]);
      const fd = new FormData();
      fd.append("token", token);
      fd.append("kind", kind);
      if (note.trim()) fd.append("note", note.trim());
      if (crewId) fd.append("crewId", String(crewId));
      if (pos) {
        fd.append("lat", String(pos.coords.latitude));
        fd.append("lng", String(pos.coords.longitude));
      }
      if (img) fd.append("photo", img, "incident.jpg");
      await post("/api/v1/ops/incident", fd);
      onSent();
    } catch (e) {
      setError(e instanceof Error ? e.message : "ส่งไม่สำเร็จ");
      setBusy(false);
    }
  }
  return (
    <div role="dialog" aria-modal="true" aria-label="แจ้งเหตุ" className="fixed inset-0 z-50 flex items-end bg-navy/60 sm:items-center sm:justify-center">
      <div className="max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl bg-bone p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:max-w-md sm:rounded-3xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xl font-bold">แจ้งเหตุ</h2>
          <button type="button" onClick={onClose} aria-label="ปิด" className="flex h-10 w-10 items-center justify-center rounded-full text-xl">
            ✕
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="ประเภทเหตุ">
          {KINDS.map(([k, icon, label]) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={`flex min-h-16 flex-col items-center justify-center rounded-2xl border-2 px-2 py-2 text-sm font-semibold ${kind === k ? "border-danger-strong bg-danger-soft text-danger" : "border-bone-2 bg-surface"}`}>
              <span className="text-2xl" aria-hidden="true">
                {icon}
              </span>
              {label}
            </button>
          ))}
        </div>
        <label className="mt-3 block text-sm font-semibold">
          รายละเอียด (ถ้ามี)
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} className="mt-1 w-full rounded-xl border border-bone-2 bg-surface px-3 py-2 text-base font-normal" />
        </label>
        <label className="mt-2 flex items-center gap-2 text-sm">
          📷 แนบรูป
          <input type="file" accept="image/*" capture="environment" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} className="text-xs" />
        </label>
        {error ? <p role="alert" className="mt-2 text-sm text-danger">{error}</p> : null}
        <button type="button" disabled={!kind || busy} onClick={send} className="mt-3 flex h-14 w-full items-center justify-center rounded-2xl bg-danger-strong text-lg font-bold text-white disabled:opacity-50">
          {busy ? "กำลังส่ง…" : "ส่งแจ้งเหตุ"}
        </button>
      </div>
    </div>
  );
}
