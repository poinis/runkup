import { beforeEach, describe, expect, it } from "vitest";
import { api, baseUrl, resetDb } from "./helpers";
import { bearer, registerRunner } from "./fixtures";

const tinyPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

async function upload(token: string, bytes: Buffer = tinyPng, type = "image/png") {
  const fd = new FormData();
  fd.append("avatar", new Blob([new Uint8Array(bytes)], { type }), "me.png");
  const res = await fetch(`${baseUrl()}/api/v1/me/avatar`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: fd });
  return { status: res.status, body: (await res.json()) as { data?: { runner: { avatarUrl: string | null } }; error?: { code: string } } };
}

describe("รูปโปรไฟล์", () => {
  beforeEach(resetDb);

  it("อัปโหลดแล้วเห็นใน /me และโปรไฟล์สาธารณะ; เปิดรูปได้โดยไม่ล็อกอิน; อัปโหลดใหม่แทนที่; ลบได้", async () => {
    const me = await registerRunner();
    const t = me.body.data.token;
    const up = await upload(t);
    expect(up.status).toBe(200);
    const url = up.body.data!.runner.avatarUrl!;
    expect(url).toMatch(/^\/api\/v1\/files\/avatars\//);

    const pub = await api<{ data: { runner: { avatarUrl: string | null } } }>("GET", "/api/v1/runners/oat");
    expect(pub.body.data.runner.avatarUrl).toBe(url);
    const img = await fetch(`${baseUrl()}${url}`);
    expect(img.status).toBe(200);
    expect(img.headers.get("content-type")).toContain("image/png");

    const up2 = await upload(t);
    const url2 = up2.body.data!.runner.avatarUrl!;
    expect(url2).not.toBe(url);
    expect((await fetch(`${baseUrl()}${url}`)).status).toBe(404);

    const del = await api<{ data: { runner: { avatarUrl: string | null } } }>("DELETE", "/api/v1/me/avatar", undefined, bearer(t));
    expect(del.body.data.runner.avatarUrl).toBeNull();
    expect((await fetch(`${baseUrl()}${url2}`)).status).toBe(404);
  });

  it("ไฟล์ไม่ใช่รูป → 400; ไม่ล็อกอิน → 401", async () => {
    const me = await registerRunner();
    const bad = await upload(me.body.data.token, Buffer.from("hello"), "text/plain");
    expect(bad.status).toBe(400);
    const fd = new FormData();
    fd.append("avatar", new Blob([new Uint8Array(tinyPng)], { type: "image/png" }), "me.png");
    const anon = await fetch(`${baseUrl()}/api/v1/me/avatar`, { method: "POST", body: fd });
    expect(anon.status).toBe(401);
  });
});
