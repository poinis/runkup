import type { MetadataRoute } from "next";

// Web App Manifest: ติดตั้ง RunKup ลงหน้าจอมือถือ (PWA)
// share_target: แชร์ไฟล์ GPX/TCX/FIT จากแอปนาฬิกาเข้า RunKup ได้ (Android) — service worker (public/sw.js) รับ POST นี้
export default function manifest(): MetadataRoute.Manifest {
  const m = {
    id: "/",
    name: "RunKup — ซ้อม แข่ง และเพื่อนนักวิ่ง",
    short_name: "RunKup",
    description: "บันทึกการซ้อม สมัครงานวิ่ง และติดตามเพื่อนนักวิ่ง",
    lang: "th",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0a1130",
    theme_color: "#0a1130",
    categories: ["sports", "health", "fitness"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "บันทึกการซ้อม", url: "/me/activities/new", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "งานวิ่ง", url: "/events", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "แจ้งเตือน", url: "/me/inbox", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
    share_target: {
      action: "/share-target",
      method: "POST",
      enctype: "multipart/form-data",
      params: {
        title: "title",
        text: "text",
        url: "url",
        files: [
          {
            name: "file",
            accept: [".gpx", ".tcx", ".fit", "application/gpx+xml", "application/vnd.garmin.tcx+xml", "application/vnd.ant.fit", "application/octet-stream"],
          },
        ],
      },
    },
  };
  return m as MetadataRoute.Manifest;
}
