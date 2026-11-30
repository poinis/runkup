"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

type Hist = { volunteerId: number; eventId: number; title: string; slug: string; startsAt: string; status: string; came: boolean; noShow: boolean; score: number | null; scoreNote: string | null; payAmount: number | null; paidAt: string | null; station: string | null };
type Entry = {
  runnerId: number;
  rkId: string;
  handle: string;
  name: string;
  nickname: string;
  phone: string;
  avatarUrl: string | null;
  status: "pending" | "approved" | "rejected";
  tags: string[];
  note: string | null;
  stats: { events: number; came: number; bad: number; avgScore: number | null; paidTotal: number; lastAt: string | null };
  history: Hist[];
};

const STATUS: Record<Entry["status"], [string, string]> = {
  pending: ["รอรับเข้าคลัง", "bg-bib-soft text-ink"],
  approved: ["ในคลัง", "bg-track-soft text-track-2"],
  rejected: ["ไม่รับ", "bg-danger-soft text-danger"],
};
const APP: Record<string, string> = { pending: "รออนุมัติ", confirmed: "ยืนยันแล้ว", cancelled: "ยกเลิกเอง", cancelled_late: "ยกเลิกกระชั้น", rejected: "ไม่รับ" };
const day = (s: string) => new Date(s).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: "Asia/Bangkok" });

async function patch(apiBase: string, runnerId: number, body: object) {
  const r = await fetch(`${apiBase}/${runnerId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: { message: string } } | null)?.error?.message ?? "ไม่สำเร็จ");
}

// eventLink: แม่แบบลิงก์งานในประวัติ ({id} = เลขงาน)
export function PoolBoard({ initial, apiBase = "/api/v1/ops/pool", eventLink = "/ops/{id}/volunteers" }: { initial: Entry[]; apiBase?: string; eventLink?: string }) {
  const eventHref = (id: number) => eventLink.replace("{id}", String(id));
  const [list, setList] = useState(initial);
  const [filter, setFilter] = useState<Entry["status"] | "all">(initial.some((e) => e.status === "pending") ? "pending" : "approved");
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const allTags = useMemo(() => [...new Set(list.flatMap((e) => e.tags))].sort((a, b) => a.localeCompare(b, "th")), [list]);
  const count = (f: Entry["status"]) => list.filter((e) => e.status === f).length;
  const shown = list.filter(
    (e) => (filter === "all" || e.status === filter) && (!tag || e.tags.includes(tag)) && (!q || `${e.name} ${e.nickname} ${e.phone} ${e.tags.join(" ")}`.toLowerCase().includes(q.toLowerCase())),
  );
  const update = async (e: Entry, body: Partial<Pick<Entry, "status" | "tags" | "note">>) => {
    setErr(null);
    try {
      await patch(apiBase, e.runnerId, body);
      setList((xs) => xs.map((x) => (x.runnerId === e.runnerId ? { ...x, ...body } : x)));
    } catch (er) {
      setErr(er instanceof Error ? er.message : "ไม่สำเร็จ");
    }
  };

  if (!list.length)
    return <p className="mt-6 rounded-[var(--radius-card)] border border-dashed border-ink/30 p-6 text-center text-sm text-smoke">ยังไม่มีอาสาในคลัง เปิดรับอาสาในแท็บ &quot;อาสา&quot; ของงาน คนที่สมัครจะเข้ามาที่นี่</p>;

  return (
    <div className="mt-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {(["pending", "approved", "rejected"] as const).map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f} className={`h-9 rounded-full px-3 text-sm font-semibold ${filter === f ? "bg-navy text-[#f3f2ec]" : "border border-bone-2"}`}>
            {STATUS[f][0]} {count(f)}
          </button>
        ))}
        <button type="button" onClick={() => setFilter("all")} aria-pressed={filter === "all"} className={`h-9 rounded-full px-3 text-sm font-semibold ${filter === "all" ? "bg-navy text-[#f3f2ec]" : "border border-bone-2"}`}>
          ทั้งหมด {list.length}
        </button>
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นชื่อ เบอร์ หรือแท็ก" aria-label="ค้นอาสา" className="h-10 w-full rounded-lg border border-bone-2 bg-surface px-3" />
      {allTags.length ? (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="กรองตามแท็ก">
          {allTags.map((t) => (
            <button key={t} type="button" onClick={() => setTag((x) => (x === t ? null : t))} aria-pressed={tag === t} className={`rounded-full px-3 py-1 text-xs font-semibold ${tag === t ? "bg-lime text-navy" : "bg-surface-2"}`}>
              #{t}
            </button>
          ))}
        </div>
      ) : null}
      {err ? (
        <p role="alert" className="text-sm text-danger">
          {err}
        </p>
      ) : null}
      <ul className="space-y-2">
        {shown.map((e) => (
          <Row key={e.runnerId} e={e} eventHref={eventHref} onUpdate={(b) => update(e, b)} />
        ))}
      </ul>
      {!shown.length ? <p className="text-sm text-smoke">ไม่มีรายการ</p> : null}
    </div>
  );
}

function Row({ e, eventHref, onUpdate }: { e: Entry; eventHref: (eventId: number) => string; onUpdate: (b: Partial<Pick<Entry, "status" | "tags" | "note">>) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [s, tone] = STATUS[e.status];
  const S = e.stats;
  return (
    <li className="rounded-[var(--radius-card)] border border-bone-2 bg-surface p-3">
      <div className="flex items-start gap-3">
        {e.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={e.avatarUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
        ) : (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-2 font-bold" aria-hidden="true">
            {e.nickname.slice(0, 1)}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2">
            <Link href={`/@${e.handle}`} className="font-semibold underline-offset-2 hover:underline">
              {e.name}
            </Link>
            <span className="text-sm text-smoke">({e.nickname})</span>
            <span className={`rounded px-2 py-0.5 text-xs font-semibold ${tone}`}>{s}</span>
          </div>
          <p className="text-sm text-ink-2">
            <a href={`tel:${e.phone}`} className="underline">
              {e.phone}
            </a>{" "}
            · มาช่วย {S.came}/{S.events} งาน{S.avgScore != null ? ` · คะแนนเฉลี่ย ${S.avgScore}` : ""}
            {S.paidTotal ? ` · จ่ายแล้ว ${S.paidTotal.toLocaleString("th-TH")} บาท` : ""}
            {S.lastAt ? ` · ล่าสุด ${day(S.lastAt)}` : ""}
            {S.bad ? <span className="text-danger"> · ยกเลิกกระชั้น/ไม่มา {S.bad}</span> : null}
          </p>
          {e.tags.length ? <p className="mt-0.5 text-xs text-sky-ink">{e.tags.map((t) => `#${t}`).join(" ")}</p> : null}
          {e.note ? <p className="mt-0.5 text-sm text-ink-2">หมายเหตุ: {e.note}</p> : null}
          <div className="mt-2 flex flex-wrap gap-2">
            {e.status !== "approved" ? (
              <button type="button" onClick={() => onUpdate({ status: "approved" })} className="h-9 rounded-full bg-track px-3 text-sm font-semibold text-primary-fg">
                รับเข้าคลัง
              </button>
            ) : null}
            {e.status !== "rejected" ? (
              <button
                type="button"
                onClick={() => {
                  if (confirm(`ไม่รับ ${e.name}? จะสมัครงานที่คุณดูแลไม่ได้อีก (เปลี่ยนใจได้ภายหลัง)`)) void onUpdate({ status: "rejected" });
                }}
                className="h-9 rounded-full border border-bone-2 px-3 text-sm font-semibold text-danger"
              >
                ไม่รับ
              </button>
            ) : null}
            <button type="button" onClick={() => setOpen((x) => !x)} aria-expanded={open} className="h-9 rounded-full border border-bone-2 px-3 text-sm font-semibold">
              {open ? "ซ่อน" : "แท็ก/หมายเหตุ/ประวัติ"}
            </button>
          </div>
          {open ? (
            <div className="mt-3 space-y-3 rounded-xl bg-surface-2 p-3">
              <form
                className="grid gap-2"
                onSubmit={(ev) => {
                  ev.preventDefault();
                  const f = new FormData(ev.currentTarget);
                  void onUpdate({
                    tags: String(f.get("tags") ?? "")
                      .split(/[,\n]/)
                      .map((t) => t.trim())
                      .filter(Boolean),
                    note: String(f.get("note") ?? "").trim() || null,
                  });
                }}
              >
                <label className="text-sm font-semibold">
                  แท็ก (คั่นด้วยจุลภาค)
                  <input name="tags" defaultValue={e.tags.join(", ")} placeholder="เช่น จุดน้ำ, มีรถ, หัวหน้าจุด" className="mt-1 h-9 w-full rounded-lg border border-bone-2 bg-surface px-2 font-normal" />
                </label>
                <label className="text-sm font-semibold">
                  หมายเหตุ (อาสาไม่เห็น)
                  <textarea name="note" defaultValue={e.note ?? ""} maxLength={500} rows={2} className="mt-1 w-full rounded-lg border border-bone-2 bg-surface p-2 font-normal" />
                </label>
                <div>
                  <button type="submit" className="h-9 rounded-full bg-navy px-4 text-sm font-semibold text-[#f3f2ec]">
                    บันทึก
                  </button>
                </div>
              </form>
              <div>
                <h3 className="text-sm font-semibold">ประวัติงานของคุณ</h3>
                {e.history.length ? (
                  <ul className="mt-1 space-y-1 text-sm">
                    {e.history.map((h) => (
                      <li key={h.volunteerId} className="flex flex-wrap gap-x-2">
                        <Link href={eventHref(h.eventId)} className="font-semibold underline-offset-2 hover:underline">
                          {h.title}
                        </Link>
                        <span className="text-smoke">{day(h.startsAt)}</span>
                        <span>{APP[h.status] ?? h.status}</span>
                        {h.station ? <span className="text-smoke">· {h.station}</span> : null}
                        {h.came ? <span className="text-track">· มาแล้ว</span> : h.noShow ? <span className="text-danger">· ไม่มา</span> : null}
                        {h.score != null ? <span>· {"★".repeat(h.score)}</span> : null}
                        {h.paidAt ? <span className="text-smoke">· จ่าย {(h.payAmount ?? 0).toLocaleString("th-TH")} บาท</span> : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-smoke">ยังไม่มี</p>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </li>
  );
}
