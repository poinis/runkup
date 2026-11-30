import { index, integer, pgTable, serial, text, uniqueIndex } from "drizzle-orm/pg-core";
import { events } from "./events";

// Shirt Stock: ไซซ์เสื้อของ Race (stock null = ไม่จำกัด, ใช้กับโหมด cutoff ก่อนตัดยอด)
export const shirtSizes = pgTable(
  "shirt_sizes",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    stock: integer("stock"),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [uniqueIndex("shirt_sizes_event_label_uq").on(t.eventId, t.label), index("shirt_sizes_event_idx").on(t.eventId)],
);
