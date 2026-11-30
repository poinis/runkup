import { handler, ok } from "@/lib/api";
import { myBank, myVolunteering, volunteerStats } from "@/services/ops-volunteer";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// GET — งานอาสาของฉัน + สถิติการมาช่วย + บัญชีรับเงิน
export const GET = handler(async (req) => {
  const runner = await requireRunner(req);
  const [items, stats, bank] = await Promise.all([myVolunteering(runner.id), volunteerStats(runner.id), myBank(runner.id)]);
  return ok({ items, stats, bank });
});
