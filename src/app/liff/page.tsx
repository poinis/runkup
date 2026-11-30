"use client";

import { useEffect, useState } from "react";
import { Logo } from "@/components/logo";
import { nextFrom } from "@/lib/liff-next";

// หน้าเข้าระบบจาก Rich menu ใน LINE (LIFF): เปิดแล้วล็อกอินด้วยบัญชี LINE อัตโนมัติ แล้วพาไปหน้า ?next=
// LIFF SDK: https://developers.line.biz/en/docs/liff/
type Liff = {
  init(o: { liffId: string }): Promise<void>;
  isLoggedIn(): boolean;
  login(o?: { redirectUri?: string }): void;
  getIDToken(): string | null;
  isInClient(): boolean;
};
declare global {
  interface Window {
    liff?: Liff;
  }
}

const SDK = "https://static.line-scdn.net/liff/edge/versions/2.26.1/sdk.js";

export default function LiffPage() {
  const [msg, setMsg] = useState("กำลังเข้าสู่ระบบด้วย LINE...");

  useEffect(() => {
    const liffId = process.env.NEXT_PUBLIC_LIFF_ID;
    const next = nextFrom(window.location.search);
    if (!liffId) {
      setMsg("ยังไม่ได้ตั้งค่า LIFF (NEXT_PUBLIC_LIFF_ID)");
      return;
    }
    let cancelled = false;
    const run = async () => {
      // มี session อยู่แล้ว → ไปต่อเลย
      const me = await fetch("/api/v1/me", { credentials: "same-origin" }).then((r) => r.ok).catch(() => false);
      if (me) {
        window.location.replace(next);
        return;
      }
      if (!window.liff) {
        await new Promise<void>((resolve, reject) => {
          const s = document.createElement("script");
          s.src = SDK;
          s.onload = () => resolve();
          s.onerror = () => reject(new Error("liff sdk"));
          document.head.appendChild(s);
        });
      }
      const liff = window.liff!;
      await liff.init({ liffId });
      if (cancelled) return;
      if (!liff.isLoggedIn()) {
        liff.login({ redirectUri: window.location.href });
        return;
      }
      const idToken = liff.getIDToken();
      if (!idToken) throw new Error("no id token");
      const res = await fetch("/api/v1/auth/line/liff", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ idToken }),
      });
      const json = (await res.json()) as { data?: { loggedIn: boolean; next: string }; error?: { message: string } };
      if (!res.ok || !json.data) throw new Error(json.error?.message ?? "login failed");
      window.location.replace(json.data.loggedIn ? next : json.data.next);
    };
    run().catch((err) => {
      console.error(err);
      setMsg("เข้าสู่ระบบด้วย LINE ไม่สำเร็จ ลองเปิดจากเมนูใน LINE อีกครั้ง");
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="flex min-h-[70vh] flex-col items-center justify-center gap-5 px-6 text-center">
      <Logo size="lg" />
      <p className="text-sm text-smoke">{msg}</p>
    </main>
  );
}
