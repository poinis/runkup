"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

type Person = {
  runnerId: number;
  handle: string;
  name: string;
  nickname: string;
  province: string;
  phone: string;
  avatarUrl: string | null;
  stats: { came: number; onTime: number; late: number; noShow: number; cancelledLate: number };
  inPool: string | null;
};
type Page = { total: number; page: number; pageSize: number; provinces: string[]; people: Person[] };
const POOL: Record<string, string> = { approved: "ในคลังทีมแล้ว", pending: "รอรับเข้าคลัง", rejected: "ทีมไม่รับ" };

export function DirectoryBoard({ teamId, initial }: { teamId: number; initial: Page }) {
  const base = `/api/v1/ops/teams/${teamId}/directory`;
  const [data, setData] = useState(initial);
  const [q, setQ] = useState("");
  const [province, setProvince] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const first = useRef(true);

  async function load(page = 0) {
    setBusy(true);
    setErr(null);
    try {
      const u = new URLSearchParams({ page: String(page) });
      if (q.trim()) u.set("q", q.trim());
      if (province) u.set("province", province);
      const r = await fetch(`${base}?${u}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j?.error?.message ?? "โหลดไม่สำเร็จ");
      setData(j.data);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = window.setTimeout(() => void load(0), 300);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, province]);

  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  return (
    <div className="mt-4 space-y-3">
      <div className="flex flex-wrap gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นชื่อ ชื่อเล่น หรือ @ชื่อผู้ใช้" aria-label="ค้นอาสา" className="h-10 min-w-0 flex-1 rounded-lg border border-bone-2 bg-surface px-3" />
        <select value={province} onChange={(e) => setProvince(e.target.value)} aria-label="จังหวัด" className="h-10 rounded-lg border border-bone-2 bg-surface px-2">
          <option value="">ทุกจังหวัด</option>
          {data.provinces.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>
      <p className="text-sm text-smoke" aria-live="polite">
        {busy ? "กำลังค้น…" : `${data.total.toLocaleString("th-TH")} คน`}
      </p>
      {err ? (
        <p role="alert" className="text-sm text-danger">
          {err}
        </p>
      ) : null}
      {data.people.length ? (
        <ul className="space-y-2">
          {data.people.map((p) => (
            <li key={p.runnerId} className="flex items-start gap-3 rounded-[var(--radius-card)] border border-bone-2 bg-surface p-3">
              {p.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.avatarUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
              ) : (
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-2 font-bold" aria-hidden="true">
                  {p.nickname.slice(0, 1)}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <Link href={`/@${p.handle}`} className="font-semibold underline-offset-2 hover:underline">
                  {p.name}
                </Link>{" "}
                <span className="text-sm text-smoke">
                  ({p.nickname}) · {p.province}
                </span>
                <p className="text-sm text-ink-2">
                  <a href={`tel:${p.phone}`} className="underline">
                    {p.phone}
                  </a>{" "}
                  · มาช่วย {p.stats.came} งาน{p.stats.came ? ` (ตรงเวลา ${p.stats.onTime})` : ""}
                  {p.stats.cancelledLate || p.stats.noShow ? <span className="text-danger"> · ยกเลิกกระชั้น {p.stats.cancelledLate} ไม่มา {p.stats.noShow}</span> : null}
                </p>
              </div>
              {p.inPool ? (
                <span className="shrink-0 rounded bg-surface-2 px-2 py-1 text-xs font-semibold">{POOL[p.inPool] ?? p.inPool}</span>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    setErr(null);
                    const r = await fetch(`${base}/${p.runnerId}`, { method: "POST" });
                    if (r.ok) setData((d) => ({ ...d, people: d.people.map((x) => (x.runnerId === p.runnerId ? { ...x, inPool: "approved" } : x)) }));
                    else setErr(((await r.json().catch(() => null)) as { error?: { message: string } } | null)?.error?.message ?? "เพิ่มไม่สำเร็จ");
                  }}
                  className="h-9 shrink-0 rounded-full bg-track px-3 text-sm font-semibold text-primary-fg"
                >
                  เพิ่มเข้าคลังทีม
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-[var(--radius-card)] border border-dashed border-ink/30 p-6 text-center text-sm text-smoke">ยังไม่มีอาสาที่ยินยอมแสดงโปรไฟล์{q || province ? "ตรงกับที่ค้น" : ""}</p>
      )}
      {pages > 1 ? (
        <div className="flex items-center justify-center gap-2">
          <button type="button" disabled={busy || data.page === 0} onClick={() => load(data.page - 1)} className="h-9 rounded-full border border-bone-2 px-3 text-sm font-semibold disabled:opacity-40">
            ก่อนหน้า
          </button>
          <span className="text-sm tabular-nums">
            {data.page + 1} / {pages}
          </span>
          <button type="button" disabled={busy || data.page + 1 >= pages} onClick={() => load(data.page + 1)} className="h-9 rounded-full border border-bone-2 px-3 text-sm font-semibold disabled:opacity-40">
            ถัดไป
          </button>
        </div>
      ) : null}
    </div>
  );
}
