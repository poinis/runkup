import { index, integer, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { registrations } from "./registrations";
import { runners } from "./runners";

// Payment Slip: หลักฐานโอนเงินของ Registration (แนบได้หลายใบ ใบล่าสุดคือที่รอตรวจ)
export const paymentSlips = pgTable(
  "payment_slips",
  {
    id: serial("id").primaryKey(),
    registrationId: integer("registration_id")
      .notNull()
      .references(() => registrations.id, { onDelete: "cascade" }),
    filePath: text("file_path").notNull(), // relative ใต้ UPLOAD_DIR: slips/<regId>/<file>
    status: text("status").notNull().default("pending"), // pending | accepted | rejected
    reviewedBy: integer("reviewed_by").references(() => runners.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    note: text("note"),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("payment_slips_registration_idx").on(t.registrationId)],
);
