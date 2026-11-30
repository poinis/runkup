import { boolean, doublePrecision, index, integer, jsonb, pgTable, real, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { events } from "./events";
import { distances } from "./race";
import { runners } from "./runners";

// Ops Room (ADR-0005) — ตารางขึ้นต้น ops_

// Station: จุดประจำการ (ดู GLOSSARY) — kind/team ดู src/lib/ops-stations.ts
export const opsStations = pgTable(
  "ops_stations",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // water | medical | traffic | patrol | marshal | baggage | food | finish | other
    team: text("team").notNull(), // police | course | volunteer | medical | <ฝ่ายที่ผู้จัดเพิ่ม>
    code: text("code"), // W1, M1, 626 — ไม่ซ้ำในงาน
    name: text("name").notNull(),
    lng: doublePrecision("lng").notNull(),
    lat: doublePrecision("lat").notNull(),
    kmMark: real("km_mark"), // ตำแหน่งตามเส้นทางของ distance_id (กม.) — ห่างเส้นเกิน 150 ม. = null
    distanceId: integer("distance_id").references(() => distances.id, { onDelete: "set null" }),
    radiusM: integer("radius_m"), // รัศมีเช็กอิน ว่าง = ค่าเริ่ม 150 ม.
    shiftStart: text("shift_start"), // HH:MM
    shiftEnd: text("shift_end"),
    needCount: integer("need_count").notNull().default(1),
    sector: text("sector"),
    note: text("note"),
    openVolunteer: boolean("open_volunteer").notNull().default(false),
    sort: integer("sort").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ops_stations_event_idx").on(t.eventId), uniqueIndex("ops_stations_event_code_uq").on(t.eventId, t.code).where(sql`${t.code} is not null`)],
);

// Crew Team: ฝ่ายต่องาน (ค่าตั้งต้น ตำรวจ/ทีมเส้นทาง/อาสาสมัคร/แพทย์ — volunteer ลบไม่ได้)
export const opsTeams = pgTable(
  "ops_teams",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    name: text("name").notNull(),
    color: text("color").notNull(),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [uniqueIndex("ops_teams_event_key_uq").on(t.eventId, t.key)],
);

// Crew: ทีมงานภาคสนามของงาน (ไม่จำเป็นต้องมีบัญชี RunKup) + จุดที่ได้รับมอบหมาย
export const opsCrew = pgTable(
  "ops_crew",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    rank: text("rank"),
    unit: text("unit"),
    phone: text("phone"),
    team: text("team").notNull(),
    role: text("role").notNull().default("staff"), // staff | lead (หัวหน้าจุด)
    note: text("note"),
    runnerId: integer("runner_id").references(() => runners.id, { onDelete: "set null" }),
    stationId: integer("station_id").references(() => opsStations.id, { onDelete: "set null" }),
    status: text("status").notNull().default("confirmed"), // confirmed | checked_in | done | no_show
    source: text("source").notNull().default("manual"), // manual | import | volunteer
    deviceId: text("device_id"), // มือถือเครื่องแรกที่เช็กอินผูกกับชื่อนี้ (ผู้ควบคุมปลดได้)
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ops_crew_event_idx").on(t.eventId), index("ops_crew_station_idx").on(t.stationId)],
);

// Crew Check-in: ทุกครั้งที่ Crew เช็กอินที่จุด (GPS + รูป) + เช็กเอาต์ในแถวเดียวกัน
export const opsCheckins = pgTable(
  "ops_checkins",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    crewId: integer("crew_id")
      .notNull()
      .references(() => opsCrew.id, { onDelete: "cascade" }),
    stationId: integer("station_id").references(() => opsStations.id, { onDelete: "set null" }),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    accuracyM: integer("accuracy_m"),
    distanceM: integer("distance_m"),
    result: text("result").notNull(), // ok | outside | manual
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }), // ผู้ควบคุมยืนยันกรณี outside
    confirmedBy: integer("confirmed_by").references(() => runners.id, { onDelete: "set null" }),
    photoPath: text("photo_path"),
    deviceId: text("device_id"),
    checkoutAt: timestamp("checkout_at", { withTimezone: true }),
    checkoutLat: doublePrecision("checkout_lat"),
    checkoutLng: doublePrecision("checkout_lng"),
    checkoutDistanceM: integer("checkout_distance_m"),
    checkoutResult: text("checkout_result"), // ok | outside | nogps | manual
    checkoutNote: text("checkout_note"),
  },
  (t) => [index("ops_checkins_event_idx").on(t.eventId), index("ops_checkins_crew_idx").on(t.crewId)],
);

// Incident: เหตุที่ Crew แจ้งจากหน้าเช็กอิน → ห้องควบคุม
export const opsIncidents = pgTable(
  "ops_incidents",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    stationId: integer("station_id").references(() => opsStations.id, { onDelete: "set null" }),
    crewId: integer("crew_id").references(() => opsCrew.id, { onDelete: "set null" }),
    kind: text("kind").notNull(), // injury | medical | traffic | supply | lost | other
    note: text("note"),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    photoPath: text("photo_path"),
    status: text("status").notNull().default("new"), // new | accepted | closed
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    acceptedBy: integer("accepted_by").references(() => runners.id, { onDelete: "set null" }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ops_incidents_event_idx").on(t.eventId, t.status)],
);

// Delivery: ของที่ต้องส่งถึงจุด (สร้างจากสูตรคำนวณ หรือเพิ่มเอง) — ทีมส่งของติ๊กส่งถึงบนมือถือ
export const opsDeliveries = pgTable(
  "ops_deliveries",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    stationId: integer("station_id")
      .notNull()
      .references(() => opsStations.id, { onDelete: "cascade" }),
    item: text("item").notNull(), // key ใน SUPPLY_ITEMS หรือ "other:<ชื่อ>"
    qtyPlan: real("qty_plan").notNull(),
    qtySent: real("qty_sent"),
    source: text("source").notNull().default("calc"), // calc | manual
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    deliveredBy: text("delivered_by"),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("ops_deliveries_uq").on(t.eventId, t.stationId, t.item)],
);

// Volunteer: Runner สมัครเป็นอาสาของงาน เลือก 1–3 Station (ops_volunteer_prefs) · อนุมัติแล้ว = สร้างแถว Crew (crew_id)
export const opsVolunteers = pgTable(
  "ops_volunteers",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    runnerId: integer("runner_id")
      .notNull()
      .references(() => runners.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("pending"), // pending | confirmed | cancelled | cancelled_late | rejected
    teamId: integer("team_id").references(() => opsVolTeams.id, { onDelete: "set null" }), // ทีมอาสาที่ดูแลใบสมัครนี้ (ว่าง = ผู้จัดดูแลเอง)
    crewId: integer("crew_id").references(() => opsCrew.id, { onDelete: "set null" }),
    note: text("note"), // ข้อความจากผู้สมัคร
    appliedAt: timestamp("applied_at", { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decidedBy: integer("decided_by").references(() => runners.id, { onDelete: "set null" }),
    cancelReason: text("cancel_reason"),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    score: integer("score"), // 1–5 ผู้จัดให้ ไม่แสดงให้อาสา
    scoreNote: text("score_note"),
    payAmount: integer("pay_amount"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    paySlipPath: text("pay_slip_path"), // ops/<eventId>/<file>
  },
  (t) => [uniqueIndex("ops_volunteers_event_runner_uq").on(t.eventId, t.runnerId), index("ops_volunteers_runner_idx").on(t.runnerId)],
);

export const opsVolunteerPrefs = pgTable(
  "ops_volunteer_prefs",
  {
    id: serial("id").primaryKey(),
    volunteerId: integer("volunteer_id")
      .notNull()
      .references(() => opsVolunteers.id, { onDelete: "cascade" }),
    stationId: integer("station_id")
      .notNull()
      .references(() => opsStations.id, { onDelete: "cascade" }),
    rank: integer("rank").notNull(), // 1–3
  },
  (t) => [uniqueIndex("ops_volunteer_prefs_uq").on(t.volunteerId, t.stationId)],
);

// Share Link: ลิงก์ดูอย่างเดียวของห้องควบคุมวันงาน (เลือกหน้า + ฝ่าย) ไม่ต้องมีบัญชี — ยกเลิกได้
export const opsShareLinks = pgTable(
  "ops_share_links",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    token: text("token").notNull(),
    label: text("label").notNull(),
    pages: jsonb("pages").$type<string[]>().notNull(), // present | control | plan | supply
    teams: jsonb("teams").$type<string[] | null>(), // null = ทุกฝ่าย
    createdBy: integer("created_by").references(() => runners.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    uses: integer("uses").notNull().default(0),
  },
  (t) => [uniqueIndex("ops_share_links_token_uq").on(t.token), index("ops_share_links_event_idx").on(t.eventId)],
);

// Landmark: สถานที่สำคัญบนเส้นทาง (วัด สะพาน จุดชมวิว) — แสดงในหน้านำเสนอ/สาธารณะ และหยุดโชว์ตอนเล่นเส้นทาง
export const opsLandmarks = pgTable(
  "ops_landmarks",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    subtitle: text("subtitle"),
    detail: text("detail"),
    icon: text("icon").notNull().default("📍"),
    color: text("color").notNull().default("#7c3aed"),
    lng: doublePrecision("lng").notNull(),
    lat: doublePrecision("lat").notNull(),
    photoPath: text("photo_path"), // landmarks/<eventId>/<file> — สาธารณะ
    credit: text("credit"),
    creditUrl: text("credit_url"),
    hold: integer("hold").notNull().default(6), // วินาทีที่หยุดโชว์ตอนเล่นเส้นทาง
    play: boolean("play").notNull().default(true), // false = แค่เด้งการ์ดไม่หยุด
    sort: integer("sort").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ops_landmarks_event_idx").on(t.eventId)],
);

// Volunteer Pool: คลังอาสาของผู้จัด (owner = ผู้สร้างงาน) ใช้ข้ามทุกงานของผู้จัดคนนั้น
// pending = สมัครครั้งแรกรอผู้จัดรับเข้าคลัง · approved = รับแล้ว (งานที่อนุมัติอัตโนมัติจะลงตำแหน่งให้ทันที) · rejected = ไม่รับ สมัครงานของผู้จัดนี้ไม่ได้
export const opsVolunteerPool = pgTable(
  "ops_volunteer_pool",
  {
    id: serial("id").primaryKey(),
    ownerId: integer("owner_id").references(() => runners.id, { onDelete: "cascade" }), // คลังของผู้จัด (team_id ว่าง)
    teamId: integer("team_id").references(() => opsVolTeams.id, { onDelete: "cascade" }), // คลังของทีมอาสา (owner_id ว่าง)
    runnerId: integer("runner_id")
      .notNull()
      .references(() => runners.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("pending"),
    tags: text("tags"), // คั่นด้วยจุลภาค
    note: text("note"), // หมายเหตุผู้จัด (อาสาไม่เห็น)
    source: text("source").notNull().default("apply"), // apply | organizer
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("ops_volunteer_pool_uq").on(t.ownerId, t.runnerId), uniqueIndex("ops_volunteer_pool_team_uq").on(t.teamId, t.runnerId), index("ops_volunteer_pool_runner_idx").on(t.runnerId)],
);

// Volunteer Team: ทีมอาสาแยกหน่วยจากผู้จัด (แบบ Montira) มีคลังอาสา/ค่าตอบแทนของตัวเอง ผูกเข้างานด้วยรหัสเชิญ
export const opsVolTeams = pgTable("ops_vol_teams", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  about: text("about"),
  createdBy: integer("created_by").references(() => runners.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const opsVolTeamMembers = pgTable(
  "ops_vol_team_members",
  {
    id: serial("id").primaryKey(),
    teamId: integer("team_id")
      .notNull()
      .references(() => opsVolTeams.id, { onDelete: "cascade" }),
    runnerId: integer("runner_id")
      .notNull()
      .references(() => runners.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("staff"), // leader (หัวหน้าทีม) | staff
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("ops_vol_team_members_uq").on(t.teamId, t.runnerId), index("ops_vol_team_members_runner_idx").on(t.runnerId)],
);

// ทีมที่ผูกกับงาน (ทีมใส่รหัสเชิญของงาน) — ใบสมัครอาสาของงานไปที่ทีม
export const opsEventTeams = pgTable(
  "ops_event_teams",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    teamId: integer("team_id")
      .notNull()
      .references(() => opsVolTeams.id, { onDelete: "cascade" }),
    linkedBy: integer("linked_by").references(() => runners.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("ops_event_teams_uq").on(t.eventId, t.teamId)],
);
