import { handler, ok } from "@/lib/api";
import { listPool } from "@/services/ops-pool";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// GET — คลังอาสาของฉัน (ในฐานะผู้จัด) พร้อมสถิติและประวัติทุกงานของฉัน
export const GET = handler(async (req) => ok({ pool: await listPool({ ownerId: (await requireRunner(req)).id }) }));
