import { index, integer, jsonb, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { runners } from "./runners";

// Activity: การ "ซ้อม" หนึ่งครั้ง (แยกจาก Running Record ที่เป็นผลงานแข่ง) — ดู GLOSSARY.md
// source: gpx | tcx | fit | manual; visibility: public (เห็นบนโปรไฟล์สาธารณะ) | private
// ไม่นับเป็น PB — PB มาจาก verified records เท่านั้น (ADR-0004)
export const activities = pgTable(
  "activities",
  {
    id: serial("id").primaryKey(),
    runnerId: integer("runner_id")
      .notNull()
      .references(() => runners.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    source: text("source").notNull(),
    visibility: text("visibility").notNull().default("public"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    distanceM: integer("distance_m").notNull(),
    movingTimeSec: integer("moving_time_sec").notNull(),
    elapsedTimeSec: integer("elapsed_time_sec"),
    elevationGainM: integer("elevation_gain_m"),
    avgHr: integer("avg_hr"),
    maxHr: integer("max_hr"),
    calories: integer("calories"),
    device: text("device"),
    // ที่มาภายนอก (strava) + id ฝั่งนั้น กันนำเข้าซ้ำ
    externalSource: text("external_source"),
    externalId: text("external_id"),
    // เส้นทาง [lng, lat][] (ลดจุดแล้ว) — ว่างถ้ากรอกเอง
    coordinates: jsonb("coordinates").$type<[number, number][]>().notNull().default([]),
    // เพซต่อกิโล: [{ km: 1, sec: 332 }, ...] กิโลสุดท้ายอาจไม่เต็ม (partial = ระยะจริงเป็นเมตร)
    splits: jsonb("splits").$type<{ km: number; sec: number; partialM?: number }[]>().notNull().default([]),
    note: text("note"),
    photoPaths: jsonb("photo_paths").$type<string[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("activities_runner_started_idx").on(t.runnerId, t.startedAt), uniqueIndex("activities_external_uq").on(t.externalSource, t.externalId)],
);

// การเชื่อม Strava ของนักวิ่ง (token เข้ารหัสด้วย ENCRYPTION_KEY) — ดู README หัวข้อ Strava
export const stravaLinks = pgTable("strava_links", {
  id: serial("id").primaryKey(),
  runnerId: integer("runner_id")
    .notNull()
    .references(() => runners.id, { onDelete: "cascade" })
    .unique(),
  athleteId: text("athlete_id").notNull().unique(),
  accessTokenEnc: text("access_token_enc").notNull(),
  refreshTokenEnc: text("refresh_token_enc").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  scope: text("scope").notNull(),
  lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
