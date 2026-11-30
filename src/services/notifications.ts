import { and, asc, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { fmtDateTime } from "@/lib/format";
import { emailConfigured, lineMessagingConfigured, sendEmail, sendLinePush } from "@/lib/messaging";
import type { EventRow } from "./events";
import type { RegistrationRow } from "./registrations";

const { notifications, runners, authIdentities, registrations, events, inbox, activities, comments } = schema;

export type Template = "registration_pending" | "registration_confirmed" | "slip_rejected" | "payment_expiring" | "event_reminder" | "meetup_joined" | "social_digest" | "volunteer_confirmed" | "volunteer_rejected";

const appUrl = () => process.env.APP_URL ?? "https://runkup.com";
// เปิดในแอป LINE ผ่าน LIFF → ล็อกอินอัตโนมัติแล้วไปหน้าแจ้งเตือน
const inboxLink = () => (process.env.NEXT_PUBLIC_LIFF_ID ? `https://liff.line.me/${process.env.NEXT_PUBLIC_LIFF_ID}?next=/me/inbox` : `${appUrl()}/me/inbox`);
const baht = (n: number) => `${n.toLocaleString("th-TH")} บาท`;

// ข้อความภาษาไทยต่อ template (ใช้ร่วม LINE/อีเมล)
export function renderMessage(template: Template, p: Record<string, unknown>): { subject: string; text: string } {
  const title = String(p.eventTitle ?? "");
  const link = `${appUrl()}/registrations/${p.registrationId}`;
  switch (template) {
    case "registration_pending":
      return {
        subject: `สมัคร ${title} แล้ว — รอชำระเงิน`,
        text: `สมัคร ${title} สำเร็จ (${p.distance})\nยอดโอน ${baht(Number(p.amount))} เข้า ${p.bankName} ${p.bankAccount} (${p.bankAccountName})\nชำระและแนบสลิปภายใน ${fmtDateTime(String(p.expiresAt))}\n${link}`,
      };
    case "registration_confirmed":
      return {
        subject: `ยืนยันการสมัคร ${title} แล้ว${p.bibNumber ? ` · BIB ${p.bibNumber}` : ""}`,
        text: `การสมัคร ${title} ยืนยันแล้ว${p.bibNumber ? `\nBIB ของคุณ: ${p.bibNumber}\nเปิด e-BIB ได้ที่ ${link}/ebib` : `\nดูรายละเอียดได้ที่ ${link}`}`,
      };
    case "slip_rejected":
      return { subject: `สลิป ${title} ไม่ผ่าน`, text: `สลิปของคุณสำหรับ ${title} ไม่ผ่าน: ${p.note}\nแนบสลิปใหม่ได้ที่ ${link}` };
    case "payment_expiring":
      return { subject: `ใกล้หมดเวลาชำระ ${title}`, text: `เหลือเวลาอีกไม่ถึง 3 ชั่วโมงในการชำระและแนบสลิปสำหรับ ${title} (หมดเวลา ${fmtDateTime(String(p.expiresAt))})\n${link}` };
    case "event_reminder":
      return { subject: `พรุ่งนี้: ${title}`, text: `เตรียมตัว! ${title} เริ่ม ${fmtDateTime(String(p.startsAt))} ที่ ${p.locationName}${p.bibNumber ? `\nBIB ${p.bibNumber} · e-BIB ${link}/ebib` : ""}` };
    case "social_digest": {
      const lines = (p.lines as string[] | undefined) ?? [];
      return { subject: "ความเคลื่อนไหวใหม่บน RunKup", text: `ความเคลื่อนไหวใหม่บน RunKup\n${lines.map((l) => `• ${l}`).join("\n")}\n\nดูทั้งหมด: ${inboxLink()}` };
    }
    case "volunteer_confirmed":
      return {
        subject: `ยืนยันเป็นอาสาสมัคร ${title} แล้ว`,
        text: `ผู้จัดยืนยันให้คุณเป็นอาสาสมัคร ${title}
จุด: ${p.station}
รายงานตัว ${fmtDateTime(String(p.reportAt))}
ดูรายละเอียดและเช็กอินวันงาน: ${appUrl()}/me/volunteer`,
      };
    case "volunteer_rejected":
      return { subject: `ใบสมัครอาสา ${title}`, text: `ผู้จัด ${title} ยังรับใบสมัครอาสาของคุณไม่ได้${p.reason ? `: ${p.reason}` : ""}
ขอบคุณที่สนใจช่วยงาน` };
    case "meetup_joined":
      return { subject: `ไปด้วย: ${title}`, text: `คุณเข้าร่วม ${title} แล้ว เจอกัน ${fmtDateTime(String(p.startsAt))} ที่ ${p.locationName}\n${appUrl()}/e/${p.slug}` };
  }
}

// enqueue ให้ runner หนึ่งคน: LINE ถ้าผูก, อีเมลถ้ามี (และไม่ปิดรับ ยกเว้นเรื่องชำระเงิน)
export async function enqueue(runnerId: number, template: Template, payload: Record<string, unknown>, dedupeKey?: string): Promise<number> {
  if (dedupeKey) {
    const dup = await db.select({ id: notifications.id }).from(notifications).where(eq(notifications.dedupeKey, dedupeKey)).limit(1);
    if (dup.length) return 0;
  }
  const [runner] = await db.select().from(runners).where(eq(runners.id, runnerId)).limit(1);
  if (!runner) return 0;
  const ids = await db.select().from(authIdentities).where(eq(authIdentities.runnerId, runnerId));
  const line = ids.find((i) => i.provider === "line");
  const email = ids.find((i) => i.provider === "email");
  const paymentRelated = ["registration_pending", "payment_expiring", "slip_rejected"].includes(template);
  const rows: (typeof notifications.$inferInsert)[] = [];
  if (line) rows.push({ runnerId, channel: "line", template, dedupeKey: dedupeKey ?? null, payload: { ...payload, to: line.providerId } });
  if (email && (runner.notifyEmail || paymentRelated)) rows.push({ runnerId, channel: "email", template, dedupeKey: dedupeKey ?? null, payload: { ...payload, to: email.providerId } });
  if (!rows.length) return 0;
  await db.insert(notifications).values(rows);
  return rows.length;
}

// ---- event hooks ----
export async function notifyRegistrationCreated(reg: RegistrationRow, event: EventRow, distanceLabel: string | null) {
  const base = { registrationId: reg.id, eventTitle: event.title, distance: distanceLabel, slug: event.slug, startsAt: event.startsAt, locationName: event.locationName };
  if (event.type === "meetup") return enqueue(reg.runnerId, "meetup_joined", base);
  if (reg.status === "confirmed") return enqueue(reg.runnerId, "registration_confirmed", { ...base, bibNumber: reg.bibNumber });
  return enqueue(reg.runnerId, "registration_pending", {
    ...base,
    amount: reg.totalAmount,
    bankName: event.bankName,
    bankAccount: event.bankAccount,
    bankAccountName: event.bankAccountName,
    expiresAt: reg.expiresAt,
  });
}
export async function notifyReviewed(reg: RegistrationRow, event: EventRow, outcome: "confirm" | "reject", note?: string) {
  const base = { registrationId: reg.id, eventTitle: event.title };
  return outcome === "confirm" ? enqueue(reg.runnerId, "registration_confirmed", { ...base, bibNumber: reg.bibNumber }) : enqueue(reg.runnerId, "slip_rejected", { ...base, note });
}

// ---- jobs ----
// ใกล้หมดเวลาชำระ: pending_payment ที่จะหมดใน 3 ชม. (ส่งครั้งเดียวต่อ registration)
export async function enqueuePaymentExpiring(): Promise<number> {
  const now = new Date();
  const soon = new Date(now.getTime() + 3 * 3_600_000);
  const rows = await db
    .select({ reg: registrations, event: events })
    .from(registrations)
    .innerJoin(events, eq(events.id, registrations.eventId))
    .where(and(eq(registrations.status, "pending_payment"), gte(registrations.expiresAt, now), lte(registrations.expiresAt, soon)));
  let n = 0;
  for (const r of rows) n += await enqueue(r.reg.runnerId, "payment_expiring", { registrationId: r.reg.id, eventTitle: r.event.title, expiresAt: r.reg.expiresAt }, `payment_expiring:reg:${r.reg.id}`);
  return n;
}

// เตือนก่อนวันงาน: งานที่เริ่มใน 20–28 ชม.ข้างหน้า สำหรับ registration ที่ confirmed
export async function enqueueEventReminders(): Promise<number> {
  const now = new Date();
  const from = new Date(now.getTime() + 20 * 3_600_000);
  const to = new Date(now.getTime() + 28 * 3_600_000);
  const rows = await db
    .select({ reg: registrations, event: events })
    .from(registrations)
    .innerJoin(events, eq(events.id, registrations.eventId))
    .where(and(eq(registrations.status, "confirmed"), gte(events.startsAt, from), lte(events.startsAt, to), inArray(events.status, ["published", "closed"])));
  let n = 0;
  for (const r of rows) {
    n += await enqueue(
      r.reg.runnerId,
      "event_reminder",
      { registrationId: r.reg.id, eventTitle: r.event.title, startsAt: r.event.startsAt, locationName: r.event.locationName, bibNumber: r.reg.bibNumber, slug: r.event.slug },
      `event_reminder:reg:${r.reg.id}`,
    );
  }
  return n;
}

// worker: ส่งคิวที่ค้าง (ครั้งละ 50)
export async function deliverQueued(limit = 50): Promise<{ sent: number; failed: number; skipped: number }> {
  const queued = await db.select().from(notifications).where(eq(notifications.status, "queued")).orderBy(asc(notifications.id)).limit(limit);
  const out = { sent: 0, failed: 0, skipped: 0 };
  for (const n of queued) {
    const { subject, text } = renderMessage(n.template as Template, n.payload);
    const to = String(n.payload.to ?? "");
    let result: { ok: true } | { ok: false; error: string };
    if (n.channel === "line") result = lineMessagingConfigured() ? await sendLinePush(to, text) : { ok: false, error: "line not configured" };
    else result = emailConfigured() ? await sendEmail(to, subject, text) : { ok: false, error: "email not configured" };
    const configured = n.channel === "line" ? lineMessagingConfigured() : emailConfigured();
    const status = result.ok ? "sent" : configured ? "failed" : "skipped";
    await db
      .update(notifications)
      .set({ status, error: result.ok ? null : result.error, sentAt: result.ok ? new Date() : null })
      .where(eq(notifications.id, n.id));
    out[status as keyof typeof out]++;
  }
  return out;
}

export async function listMyNotifications(runnerId: number, limit = 50) {
  const rows = await db.select().from(notifications).where(eq(notifications.runnerId, runnerId)).orderBy(sql`${notifications.id} desc`).limit(limit);
  return rows.map((n) => {
    const { subject, text } = renderMessage(n.template as Template, n.payload);
    return { id: n.id, channel: n.channel, template: n.template, status: n.status, subject, text, createdAt: n.createdAt, sentAt: n.sentAt };
  });
}


// ---------- สรุปโซเชียลทาง LINE ----------
// กติกา (ประหยัดโควตา OA ฟรี 300 ข้อความ/เดือน):
// - รวบรายการในกระดิ่งที่ยังไม่อ่านเป็นข้อความเดียว ไม่เกิน 1 ข้อความ / คน / SOCIAL_DIGEST_EVERY_H ชม. (ค่าเริ่ม 6)
// - รอ SOCIAL_DIGEST_DELAY_MIN นาที (ค่าเริ่ม 10) ให้เหตุการณ์ที่ตามกันมารวมเป็นก้อนเดียว
// - งดส่งช่วง SOCIAL_QUIET_HOURS ตามเวลาไทย (ค่าเริ่ม "22-7", "off" = ไม่งด)
// - ส่งเฉพาะคนที่ผูก LINE และเปิด notify_social_line; อ่านบนเว็บแล้วก่อนถึงรอบ = ไม่ส่ง
// - ใช้โควตาได้ไม่เกิน SOCIAL_LINE_QUOTA_SHARE (ค่าเริ่ม 0.7) ที่เหลือเก็บไว้ให้เรื่องสมัคร/ชำระเงิน
const num = (v: string | undefined, d: number) => (v !== undefined && v !== "" && !Number.isNaN(Number(v)) ? Number(v) : d);

export function inQuietHours(now: Date, spec = process.env.SOCIAL_QUIET_HOURS ?? "22-7"): boolean {
  if (!spec || spec === "off") return false;
  const [from, to] = spec.split("-").map(Number);
  const h = (now.getUTCHours() + 7) % 24;
  return from > to ? h >= from || h < to : h >= from && h < to;
}

export function socialQuotaAllows(used: number, limit: number | null, share = num(process.env.SOCIAL_LINE_QUOTA_SHARE, 0.7)): boolean {
  if (limit === null) return true; // แพ็กเกจไม่จำกัด
  return used < Math.floor(limit * share);
}

async function lineQuotaAllowsSocial(): Promise<boolean> {
  if (process.env.NOTIFY_MOCK === "1") return true;
  const token = process.env.LINE_MESSAGING_TOKEN;
  if (!token) return false;
  try {
    const h = { authorization: `Bearer ${token}` };
    const [q, c] = await Promise.all([
      fetch("https://api.line.me/v2/bot/message/quota", { headers: h }).then((r) => r.json() as Promise<{ type: string; value?: number }>),
      fetch("https://api.line.me/v2/bot/message/quota/consumption", { headers: h }).then((r) => r.json() as Promise<{ totalUsage: number }>),
    ]);
    return socialQuotaAllows(c.totalUsage ?? 0, q.type === "limited" ? (q.value ?? 0) : null);
  } catch {
    return false; // เช็กโควตาไม่ได้ = ไม่เสี่ยงส่ง
  }
}

const quote = (t: string, n = 40) => `“${t.length > n ? `${t.slice(0, n - 1)}…` : t}”`;
const who = (names: string[]) => (names.length === 1 ? names[0] : `${names[0]} และอีก ${names.length - 1} คน`);

type DigestItem = { id: number; type: string; actor: string; activityId: number | null; activityTitle: string | null; commentBody: string | null };

// ข้อความต่อบรรทัด: ติดตามรวมบรรทัดเดียว, ปรบมือรวมต่อการซ้อม, ความเห็นบรรทัดละอัน; เกิน max ตัดเป็น "และอีก N รายการ"
export function digestLines(items: DigestItem[], max = 5): string[] {
  const lines: string[] = [];
  const uniq = (xs: string[]) => [...new Set(xs)];
  const follows = uniq(items.filter((i) => i.type === "follow").map((i) => i.actor));
  if (follows.length) lines.push(`${who(follows)} เริ่มติดตามคุณ`);
  const kudosByAct = new Map<number, { title: string; names: string[] }>();
  for (const i of items.filter((x) => x.type === "kudos" && x.activityId)) {
    const g = kudosByAct.get(i.activityId!) ?? { title: i.activityTitle ?? "", names: [] };
    g.names.push(i.actor);
    kudosByAct.set(i.activityId!, g);
  }
  for (const g of kudosByAct.values()) lines.push(`${who(uniq(g.names))} ปรบมือให้ ${quote(g.title)}`);
  for (const i of items.filter((x) => x.type === "comment")) lines.push(`${i.actor} แสดงความเห็นใน ${quote(i.activityTitle ?? "")}: ${quote(i.commentBody ?? "", 60)}`);
  if (lines.length > max) return [...lines.slice(0, max), `และอีก ${lines.length - max} รายการ`];
  return lines;
}

export async function enqueueSocialDigests(now = new Date()): Promise<number> {
  if (inQuietHours(now)) return 0;
  const delayMin = num(process.env.SOCIAL_DIGEST_DELAY_MIN, 10);
  const everyH = num(process.env.SOCIAL_DIGEST_EVERY_H, 6);
  const cutoff = new Date(now.getTime() - delayMin * 60_000);
  const actor = sql<string>`(select nickname from runners a where a.id = ${inbox.actorId})`;
  const rows = await db
    .select({
      id: inbox.id,
      runnerId: inbox.runnerId,
      type: inbox.type,
      actor,
      activityId: inbox.activityId,
      activityTitle: activities.title,
      commentBody: comments.body,
      lineId: authIdentities.providerId,
    })
    .from(inbox)
    .innerJoin(runners, eq(runners.id, inbox.runnerId))
    .innerJoin(authIdentities, and(eq(authIdentities.runnerId, inbox.runnerId), eq(authIdentities.provider, "line")))
    .leftJoin(activities, eq(activities.id, inbox.activityId))
    .leftJoin(comments, eq(comments.id, inbox.commentId))
    .where(and(isNull(inbox.readAt), isNull(inbox.notifiedAt), lte(inbox.createdAt, cutoff), eq(runners.notifySocialLine, true), isNull(runners.suspendedAt), isNull(runners.deletedAt)))
    .orderBy(asc(inbox.createdAt));
  if (!rows.length) return 0;
  if (!(await lineQuotaAllowsSocial())) return 0;

  const byRunner = new Map<number, typeof rows>();
  for (const r of rows) byRunner.set(r.runnerId, [...(byRunner.get(r.runnerId) ?? []), r]);
  const since = new Date(now.getTime() - everyH * 3_600_000);
  let n = 0;
  for (const [runnerId, items] of byRunner) {
    const recent = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(and(eq(notifications.runnerId, runnerId), eq(notifications.template, "social_digest"), gte(notifications.createdAt, since)))
      .orderBy(desc(notifications.id))
      .limit(1);
    if (recent.length) continue; // ยังไม่ครบรอบ เก็บไว้รวมกับรอบหน้า
    const lines = digestLines(items);
    await db.insert(notifications).values({ runnerId, channel: "line", template: "social_digest", payload: { lines, count: items.length, to: items[0].lineId } });
    await db
      .update(inbox)
      .set({ notifiedAt: now })
      .where(inArray(inbox.id, items.map((i) => i.id)));
    n++;
  }
  return n;
}
