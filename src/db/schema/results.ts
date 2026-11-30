import { index, integer, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { events } from "./events";
import { registrations } from "./registrations";

// ผลการแข่งขันจาก CSV ของผู้จัด: หนึ่งแถวต่อ BIB; อัปโหลดใหม่แทนที่ทั้งชุด
export const raceResults = pgTable(
  "race_results",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    bibNumber: text("bib_number").notNull(),
    finishTimeSec: integer("finish_time_sec").notNull(),
    rank: integer("rank"),
    registrationId: integer("registration_id").references(() => registrations.id, { onDelete: "set null" }),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("race_results_event_bib_uq").on(t.eventId, t.bibNumber), index("race_results_event_idx").on(t.eventId)],
);
