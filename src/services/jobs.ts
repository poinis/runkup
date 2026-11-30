import { expirePendingRegistrations } from "./race-registration";
import { deliverQueued, enqueueEventReminders, enqueuePaymentExpiring, enqueueSocialDigests } from "./notifications";

// งาน background ที่รันเป็นรอบ (ทุก 5 นาที จาก instrumentation.ts) — ticket 15 เพิ่มส่ง notifications
export async function runJobs() {
  const expired = await expirePendingRegistrations();
  const expiring = await enqueuePaymentExpiring();
  const reminders = await enqueueEventReminders();
  const socialDigests = await enqueueSocialDigests();
  const delivered = await deliverQueued();
  return { expired, expiring, reminders, socialDigests, ...delivered, ranAt: new Date().toISOString() };
}
