// Drizzle schema ของ RunKup — ตารางจะถูกเพิ่มทีละ ticket
import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const appMeta = pgTable("app_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export * from "./runners";

export * from "./events";

export * from "./registrations";

export * from "./records";

export * from "./race";

export * from "./slips";

export * from "./shirts";

export * from "./results";

export * from "./notifications";

export * from "./routes";

export * from "./virtual";

export * from "./activities";

export * from "./social";
export * from "./ops";
