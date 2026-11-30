import { randomBytes } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import type { EventRow } from "./events";

const { events, opsShareLinks } = schema;

// ลิงก์ดูอย่างเดียว: ผู้จัดเลือกหน้า + ฝ่าย ส่งให้คนที่ไม่มีบัญชี (เช่น ผู้สนับสนุน ทีมส่งของ หัวหน้าฝ่าย)
export const SHARE_PAGES = { present: "นำเสนอ", control: "ห้องควบคุม", plan: "คำนวณของ", supply: "ส่งของ" } as const;
export type SharePage = keyof typeof SHARE_PAGES;
export const SHARE_PAGE_KEYS = Object.keys(SHARE_PAGES) as SharePage[];
export type ShareLinkRow = typeof opsShareLinks.$inferSelect;

// cookie แยกต่องาน เก็บ token ดิบ (ตรวจกับฐานข้อมูลทุกครั้ง ยกเลิกแล้วใช้ไม่ได้ทันที)
export const viewerCookieName = (eventId: number) => `rk_opsv_${eventId}`;
export const VIEWER_COOKIE_DAYS = 30;

const appUrl = () => process.env.APP_URL ?? "https://runkup.com";
const toDto = (l: ShareLinkRow) => ({ id: l.id, label: l.label, pages: l.pages, teams: l.teams, url: `${appUrl()}/ops/v/${l.token}`, createdAt: l.createdAt, revokedAt: l.revokedAt, lastUsedAt: l.lastUsedAt, uses: l.uses });
export type ShareLinkDto = ReturnType<typeof toDto>;

export async function listShareLinks(eventId: number): Promise<ShareLinkDto[]> {
  const rows = await db.select().from(opsShareLinks).where(eq(opsShareLinks.eventId, eventId)).orderBy(desc(opsShareLinks.id));
  return rows.map(toDto);
}

export async function createShareLink(e: EventRow, by: number, input: { label: string; pages: string[]; teams: string[] | null }): Promise<ShareLinkDto> {
  const pages = SHARE_PAGE_KEYS.filter((p) => input.pages.includes(p));
  if (!pages.length) throw new ApiError(400, "validation_failed", "เลือกอย่างน้อย 1 หน้า");
  const teams = input.teams?.length ? [...new Set(input.teams)].slice(0, 20) : null;
  const [row] = await db
    .insert(opsShareLinks)
    .values({ eventId: e.id, token: randomBytes(12).toString("base64url"), label: input.label.trim().slice(0, 60), pages, teams, createdBy: by })
    .returning();
  return toDto(row);
}

export async function revokeShareLink(eventId: number, id: number) {
  const [row] = await db.update(opsShareLinks).set({ revokedAt: new Date() }).where(and(eq(opsShareLinks.id, id), eq(opsShareLinks.eventId, eventId), isNull(opsShareLinks.revokedAt))).returning();
  if (!row) throw new ApiError(404, "not_found", "ไม่พบลิงก์ หรือยกเลิกไปแล้ว");
}

// เปิดลิงก์ครั้งแรก: นับการใช้ + คืนงาน/หน้าแรก
export async function openShareLink(token: string): Promise<{ link: ShareLinkRow; event: EventRow } | null> {
  if (!/^[A-Za-z0-9_-]{10,40}$/.test(token)) return null;
  const [r] = await db.select({ l: opsShareLinks, e: events }).from(opsShareLinks).innerJoin(events, eq(events.id, opsShareLinks.eventId)).where(eq(opsShareLinks.token, token)).limit(1);
  if (!r || r.l.revokedAt || !r.e.opsEnabledAt) return null;
  await db.update(opsShareLinks).set({ uses: sql`${opsShareLinks.uses} + 1`, lastUsedAt: new Date() }).where(eq(opsShareLinks.id, r.l.id));
  return { link: r.l, event: r.e };
}

// ตรวจ token จาก cookie ของงานนี้
export async function viewerLink(eventId: number, token: string | null | undefined): Promise<ShareLinkRow | null> {
  if (!token || !/^[A-Za-z0-9_-]{10,40}$/.test(token)) return null;
  const [l] = await db.select().from(opsShareLinks).where(and(eq(opsShareLinks.token, token), eq(opsShareLinks.eventId, eventId), isNull(opsShareLinks.revokedAt))).limit(1);
  return l ?? null;
}

export function cookieFromHeader(req: Request, name: string): string | null {
  const raw = req.headers.get("cookie") ?? "";
  for (const part of raw.split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1));
  }
  return null;
}

export const viewerLinkFromRequest = (req: Request, eventId: number) => viewerLink(eventId, cookieFromHeader(req, viewerCookieName(eventId)));

// กรองตามฝ่ายของลิงก์ (null = ทุกฝ่าย)
export const teamAllowed = (teams: string[] | null | undefined, team: string) => !teams || teams.includes(team);
