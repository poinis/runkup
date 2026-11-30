import { sql } from "drizzle-orm";
import { boolean, date, index, integer, jsonb, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

// Runner: บัญชีนักวิ่ง หนึ่งคนหนึ่งบัญชี (ดู GLOSSARY.md, ADR-0001)
export const runners = pgTable(
  "runners",
  {
    id: serial("id").primaryKey(),
    // Runner ID ถาวร เช่น RK-000123 — ออกจาก id โดยตรง ไม่เปลี่ยนตลอดชีพ
    runnerId: text("runner_id")
      .notNull()
      .generatedAlwaysAs(sql`'RK-' || lpad(id::text, 6, '0')`),
    handle: text("handle").notNull(),
    fullName: text("full_name").notNull(),
    nickname: text("nickname").notNull(),
    birthDate: date("birth_date").notNull(),
    gender: text("gender").notNull(), // male | female | other
    phone: text("phone").notNull(),
    province: text("province").notNull(),
    profileHidden: boolean("profile_hidden").notNull().default(false),
    isAdmin: boolean("is_admin").notNull().default(false),
    notifyEmail: boolean("notify_email").notNull().default(true),
    // สรุปความเคลื่อนไหวโซเชียล (ติดตาม/ปรบมือ/ความเห็น) ทาง LINE
    notifySocialLine: boolean("notify_social_line").notNull().default(true),
    // ยินยอมให้ทีมอาสาบน RunKup เห็นโปรไฟล์อาสา (ชื่อ ชื่อเล่น จังหวัด รูป เบอร์ สถิติการช่วยงาน) — ว่าง = ไม่แสดง
    volunteerDirectoryAt: timestamp("volunteer_directory_at", { withTimezone: true }),
    volunteerDirectoryVersion: text("volunteer_directory_version"),
    suspendedAt: timestamp("suspended_at", { withTimezone: true }),
    avatarPath: text("avatar_path"), // relative ใต้ UPLOAD_DIR: avatars/<runnerId>/<file>
    consentAt: timestamp("consent_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("runners_handle_lower_uq").on(sql`lower(${t.handle})`), uniqueIndex("runners_runner_id_uq").on(t.runnerId)],
);

// ข้อมูลอ่อนไหวแยกตาราง ส่งให้ Organizer เฉพาะเมื่อ Race ต้องใช้
export const runnerPrivate = pgTable("runner_private", {
  runnerId: integer("runner_id")
    .primaryKey()
    .references(() => runners.id, { onDelete: "cascade" }),
  nationalIdEnc: text("national_id_enc"), // AES-256-GCM
  bloodType: text("blood_type"),
  emergencyName: text("emergency_name"),
  emergencyPhone: text("emergency_phone"),
  defaultShirtSize: text("default_shirt_size"),
  // บัญชีรับค่าตอบแทนอาสา — เห็นเฉพาะผู้จัดงานที่อนุมัติให้เป็นอาสา
  bankName: text("bank_name"),
  bankAccountEnc: text("bank_account_enc"), // AES-256-GCM
  bankHolder: text("bank_holder"),
  bankQrPath: text("bank_qr_path"), // bankqr/<runnerId>/<file>
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// วิธีล็อกอินของ Runner: email (มี password) หรือ line (ticket 03)
export const authIdentities = pgTable(
  "auth_identities",
  {
    id: serial("id").primaryKey(),
    runnerId: integer("runner_id")
      .notNull()
      .references(() => runners.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(), // email | line
    providerId: text("provider_id").notNull(), // email ตัวพิมพ์เล็ก / LINE userId
    passwordHash: text("password_hash"),
    // โปรไฟล์จากผู้ให้บริการ (LINE: displayName/pictureUrl/statusMessage/language/email/friend) — อัปเดตทุกครั้งที่ล็อกอิน หรือแอดมินกดดึงใหม่
    profile: jsonb("profile").$type<{ displayName?: string | null; pictureUrl?: string | null; statusMessage?: string | null; language?: string | null; email?: string | null; friend?: boolean | null }>(),
    profileAt: timestamp("profile_at", { withTimezone: true }),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("auth_identities_provider_uq").on(t.provider, t.providerId), index("auth_identities_runner_idx").on(t.runnerId)],
);

// session เดียวกันใช้ได้ทั้ง cookie (เว็บ) และ bearer (API/Flutter) — เก็บ hash ของ token
export const sessions = pgTable(
  "sessions",
  {
    id: serial("id").primaryKey(),
    tokenHash: text("token_hash").notNull(),
    runnerId: integer("runner_id")
      .notNull()
      .references(() => runners.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("sessions_token_hash_uq").on(t.tokenHash), index("sessions_runner_idx").on(t.runnerId)],
);

// Password reset: token ใช้ครั้งเดียว หมดอายุ 1 ชม. (เก็บเฉพาะ hash)
export const passwordResets = pgTable(
  "password_resets",
  {
    id: serial("id").primaryKey(),
    runnerId: integer("runner_id")
      .notNull()
      .references(() => runners.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("password_resets_token_hash_uq").on(t.tokenHash), index("password_resets_runner_idx").on(t.runnerId)],
);
