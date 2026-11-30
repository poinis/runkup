"use client";

import { useEffect, useState } from "react";

// beforeinstallprompt ของ Chrome/Android อาจยิงก่อนคอมโพเนนต์ปุ่มจะ mount → เก็บไว้ที่ window ก่อน
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
declare global {
  interface Window {
    __rkInstall?: InstallPromptEvent | null;
  }
}

const DISMISS_KEY = "rk_install_dismissed";
const DISMISS_DAYS = 30;

// ลงทะเบียน service worker + จับ event ติดตั้ง (ใส่ไว้ใน layout ครั้งเดียว)
export function PwaRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      window.__rkInstall = e as InstallPromptEvent;
      window.dispatchEvent(new Event("rk-installable"));
    };
    const onInstalled = () => {
      window.__rkInstall = null;
      window.dispatchEvent(new Event("rk-installable"));
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  return null;
}

type Platform = "standalone" | "android" | "ios" | "inapp" | "other";

function detect(): Platform {
  const nav = navigator as Navigator & { standalone?: boolean };
  if (window.matchMedia("(display-mode: standalone)").matches || nav.standalone) return "standalone";
  const ua = navigator.userAgent;
  if (/\bLine\//i.test(ua) || /FBAN|FBAV|Instagram/i.test(ua)) return "inapp";
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (window.__rkInstall) return "android";
  return "other";
}

function dismissedRecently(): boolean {
  try {
    const t = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
    return Date.now() - t < DISMISS_DAYS * 86_400_000;
  } catch {
    return false;
  }
}

// ปุ่ม/คำแนะนำติดตั้งแอป
// variant="banner": การ์ดบนหน้าฟีด ปิดได้ (ซ่อน 30 วัน)
// variant="inline": แถวในหน้าโปรไฟล์ แสดงเสมอจนกว่าจะติดตั้ง
export function InstallApp({ variant = "banner" }: { variant?: "banner" | "inline" }) {
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [hidden, setHidden] = useState(true);
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    const update = () => setPlatform(detect());
    update();
    setHidden(variant === "banner" && dismissedRecently());
    window.addEventListener("rk-installable", update);
    return () => window.removeEventListener("rk-installable", update);
  }, [variant]);

  if (!platform || platform === "standalone" || platform === "other" || hidden) return null;

  async function install() {
    const e = window.__rkInstall;
    if (!e) return;
    await e.prompt();
    await e.userChoice.catch(() => null);
    window.__rkInstall = null;
    setPlatform(detect());
  }
  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* โหมดส่วนตัว — แค่ซ่อนรอบนี้ */
    }
    setHidden(true);
  }

  const body =
    platform === "android" ? (
      <button type="button" onClick={install} className="h-10 shrink-0 rounded-full bg-lime px-4 text-sm font-semibold text-navy">
        ติดตั้ง
      </button>
    ) : (
      <button type="button" onClick={() => setShowSteps((s) => !s)} aria-expanded={showSteps} className="h-10 shrink-0 rounded-full bg-lime px-4 text-sm font-semibold text-navy">
        วิธีติดตั้ง
      </button>
    );

  const steps =
    platform === "ios" ? (
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-ink-2">
        <li>
          แตะปุ่มแชร์{" "}
          <svg className="inline -mt-1" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-label="แชร์">
            <path d="M12 3v12M7 8l5-5 5 5M5 14v5h14v-5" />
          </svg>{" "}
          ที่แถบล่างของ Safari
        </li>
        <li>เลื่อนลงแล้วเลือก “เพิ่มไปยังหน้าจอโฮม”</li>
        <li>กด “เพิ่ม” ไอคอน RunKup จะอยู่บนหน้าจอ</li>
      </ol>
    ) : platform === "inapp" ? (
      <p className="mt-3 text-sm text-ink-2">แอปในตัว LINE/Facebook ติดตั้งไม่ได้ กดเมนู ⋯ มุมขวาแล้วเลือก “เปิดในเบราว์เซอร์” (Safari หรือ Chrome) แล้วติดตั้งจากที่นั่น</p>
    ) : null;

  if (variant === "inline") {
    return (
      <div className="rounded-[var(--radius-card)] border border-bone-2 bg-surface px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="font-semibold">ติดตั้งแอป RunKup</div>
            <div className="text-xs text-smoke">เปิดจากหน้าจอมือถือได้ทันที เต็มจอเหมือนแอป</div>
          </div>
          {body}
        </div>
        {showSteps ? steps : null}
      </div>
    );
  }

  return (
    <div className="mb-3 rounded-[var(--radius-card)] border border-lime-ink/30 bg-lime-soft px-4 py-3" role="region" aria-label="ติดตั้งแอป RunKup">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/icon-192.png" alt="" className="h-10 w-10 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <div className="font-semibold leading-tight">ติดตั้ง RunKup บนมือถือ</div>
          <div className="text-xs text-ink-2">เปิดได้จากหน้าจอโฮม แชร์ไฟล์นาฬิกาเข้ามาได้เลย</div>
        </div>
        {body}
        <button type="button" onClick={dismiss} aria-label="ปิด" className="-mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-smoke hover:bg-surface">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      {showSteps ? steps : null}
    </div>
  );
}
