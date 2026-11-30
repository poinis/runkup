import { index, integer, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { registrations } from "./registrations";
import { runners } from "./runners";

// หลักฐาน Virtual Run: ภาพหน้าจอ + ระยะ (+ เวลา) ต่อการส่งหนึ่งครั้ง
export const virtualSubmissions = pgTable(
  "virtual_submissions",
  {
    id: serial("id").primaryKey(),
    registrationId: integer("registration_id")
      .notNull()
      .references(() => registrations.id, { onDelete: "cascade" }),
    photoPath: text("photo_path").notNull(),
    distanceM: integer("distance_m").notNull(),
    durationSec: integer("duration_sec"),
    note: text("note"),
    status: text("status").notNull().default("pending"), // pending | approved | rejected
    reviewNote: text("review_note"),
    reviewedBy: integer("reviewed_by").references(() => runners.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("virtual_submissions_registration_idx").on(t.registrationId), index("virtual_submissions_status_idx").on(t.status)],
);
