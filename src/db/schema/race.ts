import { index, integer, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { events } from "./events";
import { runners } from "./runners";

// Distance: ตัวเลือกระยะใน Race แต่ละระยะมีราคา/โควตา/ช่วง BIB ของตัวเอง (ดู GLOSSARY.md)
export const distances = pgTable(
  "distances",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    distanceM: integer("distance_m").notNull(),
    price: integer("price").notNull().default(0), // บาท
    quota: integer("quota").notNull(),
    bibPrefix: text("bib_prefix"),
    bibStart: integer("bib_start").notNull().default(1),
    bibDigits: integer("bib_digits").notNull().default(4), // จำนวนหลักของเลขลำดับ (ไม่นับ prefix)
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("distances_event_label_uq").on(t.eventId, t.label), index("distances_event_idx").on(t.eventId)],
);

// Add-on: ตัวเลือกเสริมมีราคา
export const addons = pgTable(
  "addons",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    price: integer("price").notNull().default(0),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [index("addons_event_idx").on(t.eventId)],
);

// Audit log การกระทำของ RunKup Admin
export const adminActions = pgTable("admin_actions", {
  id: serial("id").primaryKey(),
  adminId: integer("admin_id")
    .notNull()
    .references(() => runners.id),
  action: text("action").notNull(), // approve_event | reject_event | suspend_event | suspend_runner ...
  targetType: text("target_type").notNull(),
  targetId: integer("target_id").notNull(),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
