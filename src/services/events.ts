import { and, desc, eq, gte, inArray, lt } from "drizzle-orm";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import type { RunnerRow } from "./runners";
import { assertRacePublishable } from "./race";

const { events, eventRoles, runners } = schema;

export type EventRow = typeof events.$inferSelect;
export type EventType = "race" | "meetup" | "virtual";
export type EventStatus = "draft" | "pending_approval" | "published" | "closed" | "cancelled" | "suspended";

// สถานะที่ถือว่า "เผยแพร่อยู่" ให้คนทั่วไปเห็น
export const PUBLIC_STATUSES: EventStatus[] = ["published", "closed"];

export function toEventDto(e: EventRow, organizer?: { handle: string; nickname: string } | null) {
  return {
    id: e.id,
    slug: e.slug,
    type: e.type,
    status: e.status,
    title: e.title,
    description: e.description,
    coverPath: e.coverPath,
    startsAt: e.startsAt,
    endsAt: e.endsAt,
    locationName: e.locationName,
    lat: e.lat,
    lng: e.lng,
    province: e.province,
    distanceM: e.distanceM,
    registrationOpensAt: e.registrationOpensAt,
    registrationClosesAt: e.registrationClosesAt,
    requiresPayment: e.requiresPayment,
    paymentWindowHours: e.paymentWindowHours,
    organizerDetails: {
      orgName: e.orgName,
      bankName: e.bankName,
      bankAccount: e.bankAccount,
      bankAccountName: e.bankAccountName,
      contactPhone: e.contactPhone,
    },
    requiredPrivateFields: e.requiredPrivateFields,
    reviewNote: e.reviewNote,
    shirtMode: e.shirtMode,
    shirtCutoffAt: e.shirtCutoffAt,
    virtual: e.type === "virtual" ? { targetDistanceM: e.virtualTargetM, cumulative: e.virtualCumulative } : null,
    publishedAt: e.publishedAt,
    createdAt: e.createdAt,
    organizer: organizer ?? null,
  };
}

// slug จากชื่อ (รองรับไทย → ตัดเหลือ a-z0-9 ถ้าไม่เหลือใช้ "event") + ตัวเลขสุ่มกันซ้ำ
export function makeSlug(title: string): string {
  const base =
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);
  const suffix = Math.random().toString(36).slice(2, 7);
  // ชื่อไทยล้วนจะเหลือแค่ตัวเลข/ว่าง → ใช้ "event" แทน
  return `${base.length >= 3 ? base : "event"}-${suffix}`;
}

export type CreateEventInput = {
  type: EventType;
  title: string;
  description?: string;
  startsAt: Date;
  endsAt?: Date | null;
  locationName: string;
  lat?: number | null;
  lng?: number | null;
  province: string;
  distanceM?: number | null;
  registrationOpensAt: Date;
  registrationClosesAt: Date;
  virtualTargetM?: number | null;
  virtualCumulative?: boolean;
};

export async function createEvent(creator: RunnerRow, input: CreateEventInput): Promise<EventRow> {
  return db.transaction(async (tx) => {
    const [event] = await tx
      .insert(events)
      .values({ ...input, description: input.description ?? "", slug: makeSlug(input.title), createdBy: creator.id })
      .returning();
    await tx.insert(eventRoles).values({ eventId: event.id, runnerId: creator.id, role: "organizer" });
    return event;
  });
}

export async function getEventByIdOrSlug(idOrSlug: string): Promise<EventRow | undefined> {
  const asId = /^\d+$/.test(idOrSlug) ? Number(idOrSlug) : undefined;
  const rows = await db
    .select()
    .from(events)
    .where(asId !== undefined ? eq(events.id, asId) : eq(events.slug, idOrSlug))
    .limit(1);
  return rows[0];
}

export async function getOrganizer(eventId: number) {
  const rows = await db
    .select({ handle: runners.handle, nickname: runners.nickname })
    .from(eventRoles)
    .innerJoin(runners, eq(runners.id, eventRoles.runnerId))
    .where(and(eq(eventRoles.eventId, eventId), eq(eventRoles.role, "organizer")))
    .limit(1);
  return rows[0] ?? null;
}

export async function roleOf(eventId: number, runnerId: number | undefined): Promise<"organizer" | "staff" | null> {
  if (!runnerId) return null;
  const rows = await db
    .select({ role: eventRoles.role })
    .from(eventRoles)
    .where(and(eq(eventRoles.eventId, eventId), eq(eventRoles.runnerId, runnerId)))
    .limit(1);
  const role = rows[0]?.role;
  // controller ใช้ได้เฉพาะ Ops Room (ดู services/ops.ts) — ไม่ได้สิทธิ์ดูผู้สมัคร/สลิป/สแกนแบบ staff
  return role === "organizer" || role === "staff" ? role : null;
}

export function canView(event: EventRow, role: string | null): boolean {
  return PUBLIC_STATUSES.includes(event.status as EventStatus) || role !== null;
}

export async function requireOrganizer(event: EventRow, runner: RunnerRow): Promise<void> {
  const role = await roleOf(event.id, runner.id);
  if (role !== "organizer" && !runner.isAdmin) throw new ApiError(403, "forbidden", "เฉพาะผู้จัดงานเท่านั้น");
}

export type OrganizerDetails = { orgName: string; bankName: string; bankAccount: string; bankAccountName: string; contactPhone: string };
export type UpdateEventInput = Partial<Omit<CreateEventInput, "type">> & {
  orgName?: string | null;
  bankName?: string | null;
  bankAccount?: string | null;
  bankAccountName?: string | null;
  contactPhone?: string | null;
  requiredPrivateFields?: string[];
  paymentWindowHours?: number;
  virtualTargetM?: number | null;
  virtualCumulative?: boolean;
};

export async function updateEvent(id: number, patch: UpdateEventInput): Promise<EventRow> {
  const [row] = await db
    .update(events)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(events.id, id))
    .returning();
  return row;
}

// งานฟรีเผยแพร่ทันที; งานเก็บเงินเข้าคิวอนุมัติ (ADR-0002)
export async function publishEvent(event: EventRow): Promise<EventRow> {
  if (!["draft", "pending_approval"].includes(event.status)) {
    throw new ApiError(409, "invalid_status", "งานนี้เผยแพร่ไปแล้วหรือถูกปิด");
  }
  if (event.type === "race") await assertRacePublishable(event);
  const next: EventStatus = event.requiresPayment ? "pending_approval" : "published";
  const [row] = await db
    .update(events)
    .set({ status: next, publishedAt: next === "published" ? new Date() : null, updatedAt: new Date() })
    .where(eq(events.id, event.id))
    .returning();
  return row;
}

export async function setStatus(event: EventRow, status: "closed" | "cancelled"): Promise<EventRow> {
  if (status === "closed" && event.status !== "published") throw new ApiError(409, "invalid_status", "ปิดได้เฉพาะงานที่เผยแพร่อยู่");
  if (event.status === "cancelled") throw new ApiError(409, "invalid_status", "งานถูกยกเลิกแล้ว");
  const [row] = await db.update(events).set({ status, updatedAt: new Date() }).where(eq(events.id, event.id)).returning();
  return row;
}

export type ListFilter = { type?: EventType; province?: string; from?: Date; to?: Date };

// รายการงานสาธารณะ: เผยแพร่อยู่ + ยังไม่ผ่านไป เรียงตามวันจัด
export async function listPublicEvents(filter: ListFilter) {
  const conds = [inArray(events.status, PUBLIC_STATUSES), gte(events.startsAt, filter.from ?? new Date())];
  if (filter.type) conds.push(eq(events.type, filter.type));
  if (filter.province) conds.push(eq(events.province, filter.province));
  if (filter.to) conds.push(lt(events.startsAt, filter.to));
  const rows = await db
    .select({ event: events, handle: runners.handle, nickname: runners.nickname })
    .from(events)
    .innerJoin(runners, eq(runners.id, events.createdBy))
    .where(and(...conds))
    .orderBy(events.startsAt)
    .limit(100);
  return rows.map((r) => toEventDto(r.event, { handle: r.handle, nickname: r.nickname }));
}

export async function listMyEvents(runnerId: number) {
  const rows = await db
    .select({ event: events, handle: runners.handle, nickname: runners.nickname })
    .from(eventRoles)
    .innerJoin(events, eq(events.id, eventRoles.eventId))
    .innerJoin(runners, eq(runners.id, events.createdBy))
    .where(eq(eventRoles.runnerId, runnerId))
    .orderBy(desc(events.createdAt));
  return rows.map((r) => toEventDto(r.event, { handle: r.handle, nickname: r.nickname }));
}

// ใช้โดย ticket ถัดไป: งานเปิดรับสมัครอยู่ไหม
export function isRegistrationOpen(e: EventRow, now = new Date()): boolean {
  return e.status === "published" && e.registrationOpensAt <= now && now < e.registrationClosesAt;
}
