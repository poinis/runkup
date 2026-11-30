import { handler, ok } from "@/lib/api";
import { selfRecordPatchSchema } from "@/lib/record-schemas";
import { parseBody } from "@/lib/validation";
import { toRecordDto } from "@/services/records";
import { deleteSelfRecord, ownSelfRecord, updateSelfRecord } from "@/services/self-records";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const rec = await ownSelfRecord(runner.id, Number(id));
  const patch = await parseBody(req, selfRecordPatchSchema);
  return ok({ record: toRecordDto(await updateSelfRecord(rec, patch)) });
});

export const DELETE = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const rec = await ownSelfRecord(runner.id, Number(id));
  await deleteSelfRecord(rec);
  return ok({ deleted: true });
});
