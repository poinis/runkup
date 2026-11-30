import { index, integer, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { activities } from "./activities";
import { runners } from "./runners";

// ติดตาม: follower → followee (ทางเดียว ไม่ต้องอนุมัติ)
export const follows = pgTable(
  "follows",
  {
    id: serial("id").primaryKey(),
    followerId: integer("follower_id")
      .notNull()
      .references(() => runners.id, { onDelete: "cascade" }),
    followeeId: integer("followee_id")
      .notNull()
      .references(() => runners.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("follows_pair_uq").on(t.followerId, t.followeeId), index("follows_followee_idx").on(t.followeeId)],
);

// ปรบมือ (kudos) ให้การซ้อม: คนละครั้งต่อกิจกรรม
export const kudos = pgTable(
  "kudos",
  {
    id: serial("id").primaryKey(),
    activityId: integer("activity_id")
      .notNull()
      .references(() => activities.id, { onDelete: "cascade" }),
    runnerId: integer("runner_id")
      .notNull()
      .references(() => runners.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("kudos_pair_uq").on(t.activityId, t.runnerId), index("kudos_activity_idx").on(t.activityId)],
);

// ความเห็นใต้การซ้อม
export const comments = pgTable(
  "comments",
  {
    id: serial("id").primaryKey(),
    activityId: integer("activity_id")
      .notNull()
      .references(() => activities.id, { onDelete: "cascade" }),
    runnerId: integer("runner_id")
      .notNull()
      .references(() => runners.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("comments_activity_idx").on(t.activityId, t.createdAt)],
);

// กล่องแจ้งเตือนในเว็บ (กระดิ่ง): ติดตาม / ปรบมือ / ความเห็น — แยกจากคิวส่ง LINE/อีเมล
export const inbox = pgTable(
  "inbox",
  {
    id: serial("id").primaryKey(),
    runnerId: integer("runner_id")
      .notNull()
      .references(() => runners.id, { onDelete: "cascade" }),
    type: text("type").notNull(), // follow | kudos | comment
    actorId: integer("actor_id")
      .notNull()
      .references(() => runners.id, { onDelete: "cascade" }),
    activityId: integer("activity_id").references(() => activities.id, { onDelete: "cascade" }),
    commentId: integer("comment_id").references(() => comments.id, { onDelete: "cascade" }),
    readAt: timestamp("read_at", { withTimezone: true }),
    // ถูกรวมเข้าข้อความสรุปทาง LINE แล้ว (หรือตัดสินว่าไม่ต้องส่ง)
    notifiedAt: timestamp("notified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("inbox_runner_idx").on(t.runnerId, t.readAt, t.createdAt)],
);
