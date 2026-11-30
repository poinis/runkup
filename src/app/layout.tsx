import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import Script from "next/script";
import "./globals.css";
import { getMessages } from "@/i18n";
import { BottomNav } from "@/components/bottom-nav";
import { Nav } from "@/components/nav";
import { PwaRegister } from "@/components/pwa";
import { THEME_COOKIE, type ThemePref } from "@/lib/theme";

const m = getMessages();

export const metadata: Metadata = {
  title: { default: m.app.name, template: `%s · ${m.app.name}` },
  description: m.app.tagline,
  applicationName: "RunKup",
  appleWebApp: { capable: true, title: "RunKup", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f6fa" },
    { media: "(prefers-color-scheme: dark)", color: "#0a1130" },
  ],
};

// ตั้ง data-theme ก่อน paint: ถ้าผู้ใช้เลือกไว้ (cookie) ใช้ค่านั้น ไม่งั้นตามระบบ
const themeScript = `(function(){try{var t=document.documentElement.getAttribute("data-theme");if(t==="light"||t==="dark")return;var d=window.matchMedia("(prefers-color-scheme: dark)").matches;document.documentElement.setAttribute("data-theme",d?"dark":"light");}catch(e){}})();`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const pref = (await cookies()).get(THEME_COOKIE)?.value as ThemePref | undefined;
  const fixed = pref === "light" || pref === "dark" ? pref : undefined;
  return (
    <html lang="th" data-theme={fixed} suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Kanit:wght@500;600;700&family=IBM+Plex+Sans+Thai:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen pb-20 md:pb-0 print:bg-white print:pb-0">
        <Script id="rk-theme" strategy="beforeInteractive">{themeScript}</Script>
        <Nav themePref={pref ?? "system"} />
        {children}
        <BottomNav />
        <PwaRegister />
      </body>
    </html>
  );
}
