import { index, integer, jsonb, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { runners } from "./runners";

// คิวแจ้งเตือน: enqueue ตอนเกิดเหตุการณ์ → worker ส่งทาง LINE (ถ้าผูก) และ/หรืออีเมล
export const notifications = pgTable(
  "notifications",
  {
    id: serial("id").primaryKey(),
    runnerId: integer("runner_id")
      .notNull()
      .references(() => runners.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(), // line | email
    template: text("template").notNull(), // registration_pending | registration_confirmed | slip_rejected | payment_expiring | event_reminder
    // dedupe key เช่น "payment_expiring:reg:12" กันส่งซ้ำ
    dedupeKey: text("dedupe_key"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    status: text("status").notNull().default("queued"), // queued | sent | failed | skipped
    error: text("error"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notifications_status_idx").on(t.status, t.createdAt), index("notifications_runner_idx").on(t.runnerId), index("notifications_dedupe_idx").on(t.dedupeKey)],
);
