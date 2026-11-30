import { boolean, doublePrecision, index, integer, jsonb, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { runners } from "./runners";

// Event: Race | Meetup | Virtual Run (ดู GLOSSARY.md); ticket 04 ใช้ฟิลด์ร่วม + Meetup
export const events = pgTable(
  "events",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull(),
    type: text("type").notNull(), // race | meetup | virtual
    status: text("status").notNull().default("draft"), // draft | pending_approval | published | closed | cancelled | suspended
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    coverPath: text("cover_path"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    locationName: text("location_name").notNull(),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    province: text("province").notNull(),
    // ระยะโดยประมาณ (เมตร) ใช้เมื่อยังไม่มี Route; ถ้ามี Route (ticket 07) ใช้ Route แทน
    distanceM: integer("distance_m"),
    registrationOpensAt: timestamp("registration_opens_at", { withTimezone: true }).notNull(),
    registrationClosesAt: timestamp("registration_closes_at", { withTimezone: true }).notNull(),
    requiresPayment: boolean("requires_payment").notNull().default(false),
    paymentWindowHours: integer("payment_window_hours").notNull().default(24),
    // ข้อมูลผู้จัดสำหรับ Race เก็บเงิน (ADR-0002: เงินโอนตรงเข้าผู้จัด)
    orgName: text("org_name"),
    bankName: text("bank_name"),
    bankAccount: text("bank_account"),
    bankAccountName: text("bank_account_name"),
    contactPhone: text("contact_phone"),
    // ฟิลด์อ่อนไหวที่ Race นี้ต้องใช้: nationalId | bloodType | emergency
    requiredPrivateFields: jsonb("required_private_fields").$type<string[]>().notNull().default([]),
    // หมายเหตุจากแอดมินตอนปฏิเสธ/อนุมัติ
    reviewNote: text("review_note"),
    // เสื้อ (ticket 12): none | limited | cutoff
    shirtMode: text("shirt_mode").notNull().default("none"),
    shirtCutoffAt: timestamp("shirt_cutoff_at", { withTimezone: true }),
    // Virtual Run: เป้าหมายระยะ (เมตร) และสะสมหลายครั้งได้หรือไม่; ช่วงส่งหลักฐาน = startsAt..endsAt
    virtualTargetM: integer("virtual_target_m"),
    virtualCumulative: boolean("virtual_cumulative").notNull().default(false),
    createdBy: integer("created_by")
      .notNull()
      .references(() => runners.id),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    // งานคู่กันใน RunOps (ห้องควบคุมวันงาน, ADR-0004) — ตั้งเมื่อผู้จัดกดเปิดครั้งแรก
    runopsEventId: integer("runops_event_id"),
    // Ops Room (ห้องควบคุมวันงานใน RunKup, ADR-0005) — ผู้จัดเปิดเมื่อไหร่
    opsEnabledAt: timestamp("ops_enabled_at", { withTimezone: true }),
    // ช่วงเช็กอินภาคสนาม HH:MM เวลาไทยของวันงาน (ว่าง = ปล่อยตัว −3 ชม. ถึง +6 ชม.)
    opsCheckinOpen: text("ops_checkin_open"),
    opsCheckinClose: text("ops_checkin_close"),
    // กำหนดการวันงาน บรรทัดละ "HH:MM รายการ" (ไทม์ไลน์ในห้องควบคุม)
    opsSchedule: text("ops_schedule"),
    // ลิงก์นำเสนอสาธารณะ /ops/p/<token> (ฝังเว็บได้, ตัดชื่อ/เบอร์ทีมงาน) — ว่าง = ปิด
    opsPublicToken: text("ops_public_token"),
    // ค่าสูตรคำนวณของที่ผู้จัดแก้ (key → number) ว่าง = ค่าตั้งต้นใน src/lib/ops-calc.ts
    opsPlanParams: jsonb("ops_plan_params").$type<Record<string, number>>(),
    // รับอาสาสมัครด้วยบัญชี RunKup (ops-room 09)
    opsVolunteerOpen: boolean("ops_volunteer_open").notNull().default(false),
    opsVolunteerAuto: boolean("ops_volunteer_auto").notNull().default(false), // อนุมัติอัตโนมัติลงตำแหน่งแรกที่ยังว่าง
    opsVolunteerCancelHours: integer("ops_volunteer_cancel_hours").notNull().default(48), // ยกเลิกหลังเส้นตาย = ยกเลิกกระชั้น
    opsVolunteerInfo: text("ops_volunteer_info"), // รายละเอียด/สิ่งที่อาสาจะได้รับ
    opsVolunteerPay: integer("ops_volunteer_pay"), // ค่าตอบแทนตั้งต้นต่อคน (บาท) ว่าง = ไม่มี
    // รหัสเชิญทีมอาสา (6 ตัว) — ว่าง = ปิด
    opsTeamInvite: text("ops_team_invite"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("events_slug_uq").on(t.slug), index("events_status_starts_idx").on(t.status, t.startsAt), index("events_created_by_idx").on(t.createdBy)],
);

// บทบาทต่องาน: organizer | staff (ADR-0003) | controller (Ops Room เท่านั้น, ADR-0005)
export const eventRoles = pgTable(
  "event_roles",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    runnerId: integer("runner_id")
      .notNull()
      .references(() => runners.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("event_roles_event_runner_uq").on(t.eventId, t.runnerId), index("event_roles_runner_idx").on(t.runnerId)],
);
