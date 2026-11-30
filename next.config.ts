import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // รันหลัง Caddy reverse proxy บน Oracle
  poweredByHeader: false,
  // test harness ใช้ distDir แยก เพื่อไม่ชน lock ของ dev server ที่รันอยู่
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  serverExternalPackages: ["pg"],
  // service worker ต้องได้ตัวใหม่เสมอ (เบราว์เซอร์/Cloudflare ห้ามแคช)
  async headers() {
    return [
      // ฝัง iframe ได้เฉพาะลิงก์นำเสนอสาธารณะ (/ops/p/<token>) หน้าอื่นกัน clickjacking
      { source: "/((?!ops/p/).*)", headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }] },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Content-Type", value: "application/javascript; charset=utf-8" }] }];
  },
};

export default nextConfig;
