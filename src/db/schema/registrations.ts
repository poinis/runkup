import { sql } from "drizzle-orm";
import { index, integer, jsonb, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { events } from "./events";
import { runners } from "./runners";

// สถานะที่ยัง "ถือที่" อยู่ — นับโควตาและห้ามซ้ำ
export const ACTIVE_REGISTRATION_STATUSES = ["pending_payment", "pending_review", "confirmed"] as const;
const sqlActive = sql`status in ('pending_payment', 'pending_review', 'confirmed')`;

// Registration: Runner หนึ่งคนต่อ Event หนึ่งงาน (ดู GLOSSARY.md)
// ticket 05: Meetup ฟรี → confirmed ทันที; ticket 10+ เติม distance/ราคา/สลิป/BIB
export const registrations = pgTable(
  "registrations",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    runnerId: integer("runner_id")
      .notNull()
      .references(() => runners.id, { onDelete: "cascade" }),
    // pending_payment | pending_review | confirmed | rejected | expired | cancelled
    status: text("status").notNull(),
    distanceId: integer("distance_id"),
    shirtSize: text("shirt_size"),
    addonsSnapshot: jsonb("addons_snapshot").$type<{ name: string; price: number }[]>().notNull().default([]),
    totalAmount: integer("total_amount").notNull().default(0), // บาท
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    bibNumber: text("bib_number"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    checkedInAt: timestamp("checked_in_at", { withTimezone: true }),
    kitReceivedAt: timestamp("kit_received_at", { withTimezone: true }),
    reviewNote: text("review_note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // ซ้ำได้เฉพาะเมื่อของเดิมถูกยกเลิก/หมดอายุ → unique เฉพาะสถานะ active
    uniqueIndex("registrations_active_uq").on(t.eventId, t.runnerId).where(sqlActive),
    index("registrations_event_status_idx").on(t.eventId, t.status),
    index("registrations_runner_idx").on(t.runnerId),
  ],
);
