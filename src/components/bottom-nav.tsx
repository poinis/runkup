"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { getMessages } from "@/i18n";

const m = getMessages();

// แถบเมนูล่างแบบแอป (มือถือเท่านั้น) ตาม mockup: หน้าแรก · งานวิ่ง · การซ้อม · โปรไฟล์
export function BottomNav() {
  const path = usePathname() ?? "/";
  const items = [
    { href: "/", label: m.bottomNav.home, match: (p: string) => p === "/", icon: <path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9z" /> },
    { href: "/events", label: m.bottomNav.events, match: (p: string) => p.startsWith("/events") || p.startsWith("/e/"), icon: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></> },
    { href: "/me/activities", label: m.bottomNav.training, match: (p: string) => p.startsWith("/me/activities") || p.startsWith("/activities/"), icon: <path d="M4 19h16M6 15l4-6 3 4 2-2 3 4" /> },
    { href: "/me", label: m.bottomNav.profile, match: (p: string) => p === "/me" || p.startsWith("/me/") && !p.startsWith("/me/activities"), icon: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></> },
  ];
  return (
    <nav aria-label="เมนูหลัก" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-bone-2 bg-bone/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden print:hidden">
      {items.map((it) => {
        const active = it.match(path);
        return (
          <Link key={it.href} href={it.href} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${active ? "text-lime-ink" : "text-smoke"}`} aria-current={active ? "page" : undefined}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {it.icon}
            </svg>
            {it.label}
          </Link>
        );
      })}
    </nav>
  );
}
