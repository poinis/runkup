"use client";

import Link from "next/link";
import { useState } from "react";
import { Unzip, UnzipInflate, gunzipSync } from "fflate";
import { Button, ErrorBox } from "@/components/ui";
import { readActivitiesCsv, trackFileName, type ExportItem } from "@/lib/strava-export";

type Phase = "pick" | "reading" | "ready" | "importing" | "done";
type Result = { imported: number; duplicate: number; failed: { title: string; reason: string }[] };

const isCsv = (name: string) => name === "activities.csv" || (name.endsWith("/activities.csv") && !name.includes("activities/activities"));

function concat(chunks: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

// อ่าน zip แบบสตรีม: แตกเฉพาะไฟล์ที่ want() เลือก ที่เหลือ (รูป/วิดีโอ) ข้ามโดยไม่คลาย → ไม่กินหน่วยความจำ
async function scanZip(file: File, want: (name: string) => boolean): Promise<Map<string, Uint8Array>> {
  const out = new Map<string, Uint8Array>();
  const pending: Promise<void>[] = [];
  const uz = new Unzip((f) => {
    if (!want(f.name)) return;
    const chunks: Uint8Array[] = [];
    pending.push(
      new Promise<void>((resolve, reject) => {
        f.ondata = (err, data, final) => {
          if (err) return reject(err);
          chunks.push(data);
          if (final) {
            out.set(f.name, concat(chunks));
            resolve();
          }
        };
        f.start();
      }),
    );
  });
  uz.register(UnzipInflate);
  const reader = file.stream().getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      uz.push(new Uint8Array(0), true);
      break;
    }
    uz.push(value);
  }
  await Promise.all(pending);
  return out;
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = (await res.json()) as { data?: T; error?: { message: string } };
  if (!res.ok || !json.data) throw new Error(json.error?.message ?? "เกิดข้อผิดพลาด");
  return json.data;
}

export function StravaImport() {
  const [zip, setZip] = useState<File | null>(null);
  const [phase, setPhase] = useState<Phase>("pick");
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<ExportItem[]>([]);
  const [withWalk, setWithWalk] = useState(false);
  const [visibility, setVisibility] = useState<"private" | "public">("private");
  const [progress, setProgress] = useState({ done: 0, total: 0, step: "" });
  const [result, setResult] = useState<Result | null>(null);

  const runs = items.filter((i) => i.kind === "run").length;
  const walks = items.filter((i) => i.kind === "walk").length;
  const others = items.length - runs - walks;
  const chosen = items.filter((i) => i.kind === "run" || (withWalk && i.kind === "walk"));

  async function onPick(f: File | null) {
    setError(null);
    setResult(null);
    setItems([]);
    setZip(f);
    if (!f) return setPhase("pick");
    setPhase("reading");
    try {
      const files = await scanZip(f, isCsv);
      const csv = [...files.values()][0];
      if (!csv) throw new Error("ไม่พบ activities.csv ในไฟล์นี้ ต้องเป็นไฟล์ zip ที่ Strava ส่งมาให้ทางอีเมล");
      const list = readActivitiesCsv(new TextDecoder().decode(csv));
      if (!list.length) throw new Error("ไม่พบกิจกรรมในไฟล์นี้");
      setItems(list);
      setPhase("ready");
    } catch (e) {
      setError(e instanceof Error ? e.message : "อ่านไฟล์ไม่สำเร็จ");
      setPhase("pick");
    }
  }

  async function run() {
    if (!zip) return;
    setError(null);
    setPhase("importing");
    const res: Result = { imported: 0, duplicate: 0, failed: [] };
    try {
      // 1) ข้ามที่เคยนำเข้าแล้ว
      setProgress({ done: 0, total: chosen.length, step: "กำลังเช็กว่ากิจกรรมไหนนำเข้าไปแล้ว…" });
      const existing = new Set<string>();
      const taken = new Set<string>();
      for (let i = 0; i < chosen.length; i += 2000) {
        const r = await postJson<{ existing: string[]; taken: string[] }>("/api/v1/me/activities/import/check", { ids: chosen.slice(i, i + 2000).map((x) => x.stravaId) });
        r.existing.forEach((x) => existing.add(x));
        r.taken.forEach((x) => taken.add(x));
      }
      const todo = chosen.filter((x) => !existing.has(x.stravaId) && !taken.has(x.stravaId));
      res.duplicate = existing.size;
      for (const x of chosen.filter((c) => taken.has(c.stravaId))) res.failed.push({ title: x.title, reason: "อยู่ในบัญชี RunKup อื่นแล้ว" });

      // 2) แตกเฉพาะไฟล์ของกิจกรรมที่จะนำเข้า
      setProgress({ done: 0, total: todo.length, step: "กำลังแตกไฟล์จาก zip…" });
      const wanted = new Set(todo.map((x) => x.filename).filter(Boolean) as string[]);
      const files = wanted.size ? await scanZip(zip, (n) => wanted.has(n)) : new Map<string, Uint8Array>();

      // 3) ส่งขึ้นทีละรายการ (พร้อมกัน 3)
      let done = 0;
      setProgress({ done, total: todo.length, step: "กำลังนำเข้า" });
      const queue = [...todo];
      const worker = async () => {
        for (let x = queue.shift(); x; x = queue.shift()) {
          try {
            const fd = new FormData();
            fd.append("stravaId", x.stravaId);
            fd.append("visibility", visibility);
            fd.append("title", x.title);
            if (x.note) fd.append("note", x.note);
            const raw = x.filename ? files.get(x.filename) : undefined;
            if (raw) {
              const { name, gz } = trackFileName(x.filename!);
              const bytes = gz ? gunzipSync(raw) : raw;
              fd.append("file", new File([bytes as BlobPart], name));
              files.delete(x.filename!);
            } else {
              if (!x.startedAt || !x.distanceM || !x.movingTimeSec) throw new Error("ไม่มีไฟล์ และข้อมูลระยะ/เวลาไม่ครบ");
              fd.append("startedAt", x.startedAt);
              fd.append("distanceM", String(x.distanceM));
              fd.append("movingTimeSec", String(x.movingTimeSec));
            }
            const r = await fetch("/api/v1/me/activities/import", { method: "POST", body: fd });
            const json = (await r.json()) as { data?: { status: string }; error?: { message: string } };
            if (!r.ok || !json.data) throw new Error(json.error?.message ?? `HTTP ${r.status}`);
            if (json.data.status === "duplicate") res.duplicate++;
            else res.imported++;
          } catch (e) {
            res.failed.push({ title: x.title, reason: e instanceof Error ? e.message : "นำเข้าไม่สำเร็จ" });
          }
          done++;
          setProgress((p) => ({ ...p, done }));
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      setResult(res);
      setPhase("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "นำเข้าไม่สำเร็จ");
      setResult(res);
      setPhase("done");
    }
  }

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="space-y-5">
      <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface px-4 py-4">
        <h2 className="text-lg font-bold">ขอไฟล์จาก Strava</h2>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[15px] text-ink-2">
          <li>
            เปิด{" "}
            <a href="https://www.strava.com/athlete/delete_your_account" target="_blank" rel="noreferrer" className="font-semibold text-bib-ink underline">
              หน้าดาวน์โหลดข้อมูลของ Strava
            </a>{" "}
            แล้วล็อกอิน
          </li>
          <li>
            ที่ขั้นตอน “Download Request (optional)” กด <b>Request Your Archive</b> หน้านี้ชื่อว่าลบบัญชี แต่กดขอไฟล์อย่างเดียว <b>บัญชีไม่ถูกลบ</b>
          </li>
          <li>รออีเมลจาก Strava ส่วนใหญ่ไม่กี่ชั่วโมง แล้วกดดาวน์โหลดไฟล์ zip</li>
          <li>เลือกไฟล์ zip นั้นด้านล่าง ไม่ต้องแตกไฟล์เอง</li>
        </ol>
        <p className="mt-2 text-xs text-smoke">ไฟล์ zip มักใหญ่ ทำบนคอมพิวเตอร์จะเร็วกว่า ระบบอ่านเฉพาะการวิ่ง ไม่อัปโหลดรูปหรือข้อมูลอื่นใน zip</p>
      </section>

      <ErrorBox message={error} />

      {phase === "pick" || phase === "reading" ? (
        <label className="block">
          <span className="sr-only">เลือกไฟล์ zip จาก Strava</span>
          <input
            type="file"
            accept=".zip,application/zip"
            disabled={phase === "reading"}
            onChange={(e) => onPick(e.target.files?.[0] ?? null)}
            className="block w-full rounded-xl border border-dashed border-ink/30 bg-surface px-3 py-6 text-sm file:mr-3 file:rounded-full file:border-0 file:bg-lime file:px-4 file:py-2 file:font-semibold file:text-navy"
          />
          {phase === "reading" ? (
            <p role="status" className="mt-2 text-sm text-smoke">
              กำลังอ่านรายการกิจกรรม…
            </p>
          ) : null}
        </label>
      ) : null}

      {phase === "ready" ? (
        <section className="rounded-[var(--radius-card)] border border-bone-2 bg-surface px-4 py-4">
          <div className="text-sm text-smoke">{zip?.name}</div>
          <div className="mt-1 text-[15px]">
            พบ <b className="tabular-nums">{items.length}</b> กิจกรรม: วิ่ง <b className="tabular-nums">{runs}</b> · เดิน/เดินป่า <b className="tabular-nums">{walks}</b> · อื่นๆ <b className="tabular-nums">{others}</b> (ไม่นำเข้า)
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={withWalk} onChange={(e) => setWithWalk(e.target.checked)} className="accent-track" />
            นำเข้าเดินและเดินป่าด้วย
          </label>
          <fieldset className="mt-3">
            <legend className="text-sm font-semibold">ใครเห็นการซ้อมที่นำเข้า</legend>
            <label className="mt-1 flex items-center gap-2 text-sm">
              <input type="radio" name="vis" checked={visibility === "private"} onChange={() => setVisibility("private")} className="accent-track" />
              เฉพาะฉัน (เปลี่ยนทีละรายการได้ภายหลัง)
            </label>
            <label className="mt-1 flex items-center gap-2 text-sm">
              <input type="radio" name="vis" checked={visibility === "public"} onChange={() => setVisibility("public")} className="accent-track" />
              ทุกคน แสดงในโปรไฟล์
            </label>
            <p className="mt-1 text-xs text-smoke">ไฟล์จาก Strava ไม่บอกว่ากิจกรรมไหนตั้งเป็นส่วนตัว จึงตั้งค่าเริ่มต้นเป็นเฉพาะฉัน</p>
          </fieldset>
          <div className="mt-4 flex gap-2">
            <Button type="button" onClick={run} disabled={!chosen.length} className="flex-1">
              นำเข้า {chosen.length} รายการ
            </Button>
            <Button type="button" variant="secondary" onClick={() => onPick(null)}>
              เปลี่ยนไฟล์
            </Button>
          </div>
        </section>
      ) : null}

      {phase === "importing" ? (
        <section role="status" aria-live="polite" className="rounded-[var(--radius-card)] border border-bone-2 bg-surface px-4 py-4">
          <div className="text-sm font-semibold">{progress.step}</div>
          <div className="mt-2 h-3 overflow-hidden rounded-full bg-bone-2">
            <div className="h-full rounded-full bg-lime transition-[width]" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-1 text-xs text-smoke tabular-nums">
            {progress.done} / {progress.total}
          </div>
          <p className="mt-2 text-xs text-smoke">อย่าปิดหน้านี้จนกว่าจะเสร็จ ถ้าหลุดกลางทาง นำเข้าใหม่ได้ รายการที่เข้าแล้วจะถูกข้าม</p>
        </section>
      ) : null}

      {phase === "done" && result ? (
        <section role="status" className="rounded-[var(--radius-card)] border border-lime-ink/30 bg-lime-soft px-4 py-4">
          <h2 className="text-lg font-bold">นำเข้าเสร็จแล้ว</h2>
          <ul className="mt-1 text-[15px]">
            <li>
              นำเข้าใหม่ <b className="tabular-nums">{result.imported}</b> รายการ
            </li>
            <li>
              มีอยู่แล้ว ข้ามไป <b className="tabular-nums">{result.duplicate}</b> รายการ
            </li>
            {result.failed.length ? (
              <li>
                ไม่สำเร็จ <b className="tabular-nums">{result.failed.length}</b> รายการ
              </li>
            ) : null}
          </ul>
          {result.failed.length ? (
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer font-semibold">ดูรายการที่ไม่สำเร็จ</summary>
              <ul className="mt-1 space-y-0.5 text-ink-2">
                {result.failed.slice(0, 50).map((f, i) => (
                  <li key={i}>
                    {f.title}: {f.reason}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          <Link href="/me/activities" className="mt-3 inline-flex h-10 items-center rounded-full bg-navy px-5 text-sm font-semibold text-[#f3f2ec]">
            ไปที่การซ้อมของฉัน
          </Link>
        </section>
      ) : null}
    </div>
  );
}
