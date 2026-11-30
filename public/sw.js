// RunKup service worker — ตั้งใจให้เล็ก:
// 1) รับไฟล์ที่แชร์มาจากแอปอื่น (Web Share Target) เก็บไว้ใน Cache แล้วพาไปหน้าบันทึกการซ้อม
// 2) ไม่มีเน็ตตอนเปิดหน้า → แสดงหน้า /offline
// ไม่แคชหน้าเว็บหรือ API อื่นใด (ข้อมูลต้องสดเสมอ)
const VERSION = "rk-v1";
const OFFLINE_URL = "/offline";
const SHARE_CACHE = "rk-share";
const SHARED_FILE = "/__shared/file";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll([OFFLINE_URL, "/icons/icon-192.png"]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== SHARE_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function receiveShare(request) {
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (file && typeof file === "object" && "name" in file) {
      const cache = await caches.open(SHARE_CACHE);
      await cache.put(
        SHARED_FILE,
        new Response(file, { headers: { "content-type": file.type || "application/octet-stream", "x-file-name": encodeURIComponent(file.name) } }),
      );
      return Response.redirect("/me/activities/new?shared=1", 303);
    }
  } catch (e) {
    // ตกไปแสดงข้อความว่าไม่พบไฟล์
  }
  return Response.redirect("/me/activities/new?shared=missing", 303);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.method === "POST" && url.pathname === "/share-target") {
    event.respondWith(receiveShare(request));
    return;
  }

  if (request.method === "GET" && request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL, { ignoreSearch: true }).then((r) => r || Response.error())));
  }
});
