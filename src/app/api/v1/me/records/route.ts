import { handler, ok } from "@/lib/api";
import { selfRecordSchema } from "@/lib/record-schemas";
import { parseBody } from "@/lib/validation";
import { computeStats, listRecords, toRecordDto } from "@/services/records";
import { createSelfRecord } from "@/services/self-records";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// GET /api/v1/me/records — ประวัติของฉัน + สถิติ
export const GET = handler(async (req) => {
  const runner = await requireRunner(req);
  const records = await listRecords(runner.id);
  return ok({ stats: computeStats(records), records: records.map(toRecordDto) });
});

// POST /api/v1/me/records — เพิ่ม Self-reported Record
export const POST = handler(async (req) => {
  const runner = await requireRunner(req);
  const body = await parseBody(req, selfRecordSchema);
  const rec = await createSelfRecord(runner.id, body);
  return ok({ record: toRecordDto(rec) }, { status: 201 });
});
