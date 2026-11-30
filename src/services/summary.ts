import { and, eq, isNotNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { EventRow } from "./events";
import { listDistances } from "./race";
import { shirtsSummary } from "./shirts";
import { resultsSummary } from "./results";

const { registrations } = schema;

// สรุปตัวเลขของงานสำหรับผู้จัด (ticket 14 เพิ่มผลการแข่งขัน)
export async function eventSummary(event: EventRow) {
  const byStatus = await db
    .select({ status: registrations.status, distanceId: registrations.distanceId, n: sql<number>`count(*)::int`, amount: sql<number>`coalesce(sum(total_amount),0)::int` })
    .from(registrations)
    .where(eq(registrations.eventId, event.id))
    .groupBy(registrations.status, registrations.distanceId);

  const statusTotals: Record<string, number> = {};
  for (const r of byStatus) statusTotals[r.status] = (statusTotals[r.status] ?? 0) + r.n;
  const confirmedAmount = byStatus.filter((r) => r.status === "confirmed").reduce((s, r) => s + r.amount, 0);

  const distances = await listDistances(event.id);
  const perDistance = distances.map((d) => {
    const rows = byStatus.filter((r) => r.distanceId === d.id);
    const confirmed = rows.filter((r) => r.status === "confirmed").reduce((s, r) => s + r.n, 0);
    const pending = rows.filter((r) => ["pending_payment", "pending_review"].includes(r.status)).reduce((s, r) => s + r.n, 0);
    return { id: d.id, label: d.label, quota: d.quota, confirmed, pending, left: Math.max(0, d.quota - confirmed - pending) };
  });

  const checkedIn = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(registrations)
    .where(and(eq(registrations.eventId, event.id), isNotNull(registrations.checkedInAt)));
  const kit = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(registrations)
    .where(and(eq(registrations.eventId, event.id), isNotNull(registrations.kitReceivedAt)));

  return {
    registrations: {
      total: Object.entries(statusTotals)
        .filter(([k]) => ["pending_payment", "pending_review", "confirmed"].includes(k))
        .reduce((s, [, n]) => s + n, 0),
      confirmed: statusTotals.confirmed ?? 0,
      pendingPayment: statusTotals.pending_payment ?? 0,
      pendingReview: statusTotals.pending_review ?? 0,
      rejected: statusTotals.rejected ?? 0,
      expired: statusTotals.expired ?? 0,
      cancelled: statusTotals.cancelled ?? 0,
      confirmedAmount,
      checkedIn: checkedIn[0]?.n ?? 0,
      kitReceived: kit[0]?.n ?? 0,
    },
    distances: perDistance,
    shirts: await shirtsSummary(event),
    results: await resultsSummary(event.id),
  };
}
