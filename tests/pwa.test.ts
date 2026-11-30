import { describe, expect, it } from "vitest";
import { baseUrl } from "./helpers";

type Manifest = {
  name: string;
  short_name: string;
  display: string;
  start_url: string;
  icons: { src: string; sizes: string; purpose?: string }[];
  share_target?: { action: string; method: string; enctype: string; params: { files?: { name: string; accept: string[] }[] } };
};

describe("ติดตั้งเป็นแอป (PWA)", () => {
  it("manifest มีชื่อ/โหมด standalone/ไอคอน any+maskable/share_target รับ .gpx .fit .tcx และไอคอนโหลดได้", async () => {
    const res = await fetch(`${baseUrl()}/manifest.webmanifest`);
    expect(res.status).toBe(200);
    const m = (await res.json()) as Manifest;
    expect(m.short_name).toBe("RunKup");
    expect(m.display).toBe("standalone");
    expect(m.icons.some((i) => i.sizes === "512x512" && i.purpose === "maskable")).toBe(true);
    expect(m.icons.some((i) => i.sizes === "192x192")).toBe(true);
    for (const i of m.icons) expect((await fetch(`${baseUrl()}${i.src}`)).status).toBe(200);
    expect(m.share_target).toMatchObject({ action: "/share-target", method: "POST", enctype: "multipart/form-data" });
    const accept = m.share_target!.params.files![0].accept;
    for (const ext of [".gpx", ".fit", ".tcx"]) expect(accept).toContain(ext);
  });

  it("service worker เสิร์ฟได้และห้ามแคช; หน้า /offline มีอยู่", async () => {
    const sw = await fetch(`${baseUrl()}/sw.js`);
    expect(sw.status).toBe(200);
    expect(sw.headers.get("cache-control")).toContain("no-cache");
    expect(await sw.text()).toContain("/share-target");
    expect((await fetch(`${baseUrl()}/offline`)).status).toBe(200);
  });

  it("POST /share-target ที่หลุดมาถึงเซิร์ฟเวอร์ (SW ยังไม่ทำงาน) → 303 ไปหน้าบันทึกการซ้อมพร้อมบอกให้แชร์ใหม่", async () => {
    const fd = new FormData();
    fd.append("file", new Blob(["<gpx/>"], { type: "application/gpx+xml" }), "run.gpx");
    const res = await fetch(`${baseUrl()}/share-target`, { method: "POST", body: fd, redirect: "manual" });
    expect(res.status).toBe(303);
    expect(new URL(res.headers.get("location")!).pathname + new URL(res.headers.get("location")!).search).toBe("/me/activities/new?shared=missing");
  });
});
