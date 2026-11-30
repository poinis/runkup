"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// เมนูย่อย Ops Room — ส่วนที่ยังไม่มี (ticket ถัดไป) แสดงเป็นจาง "เร็วๆ นี้"
const TABS: { seg: string; label: string; ready: boolean }[] = [
  { seg: "", label: "ภาพรวม", ready: true },
  { seg: "route", label: "เส้นทาง", ready: true },
  { seg: "landmarks", label: "แลนด์มาร์ก", ready: true },
  { seg: "stations", label: "จุดประจำการ", ready: true },
  { seg: "crew", label: "ทีมงาน", ready: true },
  { seg: "volunteers", label: "อาสา", ready: true },
  { seg: "control", label: "ห้องควบคุม", ready: true },
  { seg: "present", label: "นำเสนอ", ready: true },
  { seg: "plan", label: "คำนวณ", ready: true },
  { seg: "supply", label: "ส่งของ", ready: true },
];

export function OpsTabs({ eventId, only = null }: { eventId: number; only?: string[] | null }) {
  const path = usePathname() ?? "";
  const base = `/ops/${eventId}`;
  return (
    <nav aria-label="เมนูห้องควบคุมวันงาน" className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1">
      {TABS.filter((t) => !only || only.includes(t.seg)).map((t) => {
        const href = t.seg ? `${base}/${t.seg}` : base;
        const active = t.seg ? path.startsWith(href) : path === base;
        if (!t.ready)
          return (
            <span key={t.seg} className="shrink-0 cursor-default rounded-full px-3 py-1.5 text-sm text-smoke/70" title="เร็วๆ นี้">
              {t.label}
            </span>
          );
        return (
          <Link
            key={t.seg}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold ${active ? "bg-navy text-[#f3f2ec]" : "text-ink hover:bg-surface-2"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
