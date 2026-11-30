import { boolean, date, index, integer, jsonb, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { events } from "./events";
import { registrations } from "./registrations";
import { runners } from "./runners";

// Running Record: การวิ่งหนึ่งครั้งในประวัติของ Runner (ดู GLOSSARY.md)
// source: registration (Race เช็กอิน) | meetup_checkin | virtual_submission | self_reported
export const runningRecords = pgTable(
  "running_records",
  {
    id: serial("id").primaryKey(),
    runnerId: integer("runner_id")
      .notNull()
      .references(() => runners.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    eventId: integer("event_id").references(() => events.id, { onDelete: "set null" }),
    registrationId: integer("registration_id").references(() => registrations.id, { onDelete: "set null" }),
    // snapshot กันงานถูกลบ/เปลี่ยนชื่อ
    eventTitle: text("event_title").notNull(),
    eventType: text("event_type"),
    date: date("date").notNull(),
    distanceM: integer("distance_m").notNull(),
    finishTimeSec: integer("finish_time_sec"),
    rank: integer("rank"),
    verified: boolean("verified").notNull().default(false),
    note: text("note"),
    photoPaths: jsonb("photo_paths").$type<string[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // หนึ่ง registration ให้ record เดียว (idempotent)
    uniqueIndex("running_records_registration_uq").on(t.registrationId),
    index("running_records_runner_date_idx").on(t.runnerId, t.date),
  ],
);
