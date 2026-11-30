import { handler, ok } from "@/lib/api";
import { requireRunner } from "@/services/sessions";
import { listInbox, markInboxRead, unreadCount } from "@/services/social";

export const dynamic = "force-dynamic";

// GET /api/v1/me/inbox — แจ้งเตือนในเว็บ (ติดตาม/ปรบมือ/ความเห็น) + จำนวนยังไม่อ่าน
export const GET = handler(async (req) => {
  const me = await requireRunner(req);
  const [items, unread] = await Promise.all([listInbox(me.id), unreadCount(me.id)]);
  return ok({ items, unread });
});

// POST — ทำเครื่องหมายว่าอ่านแล้วทั้งหมด
export const POST = handler(async (req) => {
  const me = await requireRunner(req);
  await markInboxRead(me.id);
  return ok({ unread: 0 });
});
