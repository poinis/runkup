"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { getMessages } from "@/i18n";
import { clientApi } from "@/lib/client-api";

const m = getMessages();

// ปุ่มติดตาม/เลิกติดตาม บนโปรไฟล์สาธารณะ (optimistic)
export function FollowButton({ handle, initial, loggedIn, size = "md" }: { handle: string; initial: boolean; loggedIn: boolean; size?: "sm" | "md" }) {
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);
  const cls = size === "sm" ? "h-8 px-3 text-xs" : "h-10 px-4 text-sm";
  if (!loggedIn) {
    return (
      <a href={`/login?next=/@${handle}`} className={`${cls} inline-flex items-center rounded-full bg-bib font-semibold text-navy`}>
        {m.social.follow}
      </a>
    );
  }
  async function toggle() {
    const next = !on;
    setOn(next);
    setBusy(true);
    try {
      await clientApi(next ? "POST" : "DELETE", `/api/v1/runners/${handle}/follow`);
      router.refresh();
    } catch {
      setOn(!next);
    } finally {
      setBusy(false);
    }
  }
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      className={`${cls} inline-flex items-center rounded-full font-semibold transition disabled:opacity-60 ${on ? "border border-bone-2 bg-surface text-smoke" : "bg-bib text-navy hover:bg-bib-2"}`}
    >
      {on ? `✓ ${m.social.following}` : m.social.follow}
    </button>
  );
}

// ปุ่มปรบมือ (optimistic) ใช้ทั้งในการ์ดและหน้ารายละเอียด
export function KudosButton({ activityId, count: c0, mine: m0, loggedIn, compact = false }: { activityId: number; count: number; mine: boolean; loggedIn: boolean; compact?: boolean }) {
  const [count, setCount] = useState(c0);
  const [mine, setMine] = useState(m0);
  const [busy, setBusy] = useState(false);

  async function toggle(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!loggedIn) {
      window.location.href = `/login?next=/activities/${activityId}`;
      return;
    }
    const next = !mine;
    setMine(next);
    setCount((n) => n + (next ? 1 : -1));
    setBusy(true);
    try {
      const r = await clientApi<{ kudosCount: number; hasKudoed: boolean }>(next ? "POST" : "DELETE", `/api/v1/activities/${activityId}/kudos`);
      setCount(r.kudosCount);
      setMine(r.hasKudoed);
    } catch {
      setMine(!next);
      setCount((n) => n - (next ? 1 : -1));
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-pressed={mine}
      className={`inline-flex items-center gap-1.5 rounded-full font-semibold transition disabled:opacity-60 ${
        compact ? "px-2.5 py-1 text-xs" : "px-4 py-2 text-sm"
      } ${mine ? "bg-lime text-navy" : "border border-bone-2 bg-surface text-ink hover:border-smoke"}`}
    >
      <svg width={compact ? 14 : 16} height={compact ? 14 : 16} viewBox="0 0 24 24" fill={mine ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M7 11v9H4v-9h3zm3 9h7a2 2 0 0 0 2-1.6l1.2-6A2 2 0 0 0 18.2 10H14V6a2 2 0 0 0-2-2l-2 7v9z" />
      </svg>
      {mine ? m.social.kudosed : m.social.kudos}
      <span className="tabular-nums">{count}</span>
    </button>
  );
}

// แชร์: Web Share API ถ้ามี (มือถือ) ไม่งั้นเมนู LINE / Facebook / X / คัดลอกลิงก์
export function ShareButton({ url, title, text, compact = false }: { url: string; title: string; text?: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const abs = () => (url.startsWith("http") ? url : `${window.location.origin}${url}`);

  async function share(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title, text: text ?? title, url: abs() });
        return;
      } catch {
        /* ผู้ใช้ยกเลิก */
        return;
      }
    }
    setOpen((o) => !o);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(abs());
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      prompt(m.social.copyLink, abs());
    }
  }
  const enc = () => encodeURIComponent(abs());
  const encT = () => encodeURIComponent(text ?? title);

  return (
    <span className="relative inline-block">
      <button
        type="button"
        onClick={share}
        aria-label={m.social.share}
        className={`inline-flex items-center gap-1.5 rounded-full border border-bone-2 bg-surface font-semibold text-ink hover:border-smoke ${compact ? "px-2.5 py-1 text-xs" : "px-4 py-2 text-sm"}`}
      >
        <svg width={compact ? 14 : 16} height={compact ? 14 : 16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
          <path d="M12 3v12M7 8l5-5 5 5M5 14v5h14v-5" />
        </svg>
        {copied ? m.social.shareCopied : m.social.share}
      </button>
      {open ? (
        <span className="absolute right-0 z-20 mt-2 flex w-48 flex-col overflow-hidden rounded-xl border border-bone-2 bg-surface text-sm shadow-lg">
          <a href={`https://social-plugins.line.me/lineit/share?url=${enc()}`} target="_blank" rel="noreferrer" className="px-3 py-2 hover:bg-surface-2" onClick={() => setOpen(false)}>
            {m.social.shareLine}
          </a>
          <a href={`https://www.facebook.com/sharer/sharer.php?u=${enc()}`} target="_blank" rel="noreferrer" className="px-3 py-2 hover:bg-surface-2" onClick={() => setOpen(false)}>
            {m.social.shareFacebook}
          </a>
          <a href={`https://twitter.com/intent/tweet?url=${enc()}&text=${encT()}`} target="_blank" rel="noreferrer" className="px-3 py-2 hover:bg-surface-2" onClick={() => setOpen(false)}>
            {m.social.shareX}
          </a>
          <button type="button" onClick={() => { copy(); setOpen(false); }} className="px-3 py-2 text-left hover:bg-surface-2">
            {m.social.copyLink}
          </button>
        </span>
      ) : null}
    </span>
  );
}
