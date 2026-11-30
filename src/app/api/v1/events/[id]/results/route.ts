import { ApiError, handler, ok } from "@/lib/api";
import { getEventByIdOrSlug, roleOf } from "@/services/events";
import { applyResults, parseResultsCsv, resultsSummary } from "@/services/results";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// POST multipart "file" (CSV: bib,time[,rank]) — แทนที่ผลทั้งชุด; รายงานแถวผิด/BIB ไม่ตรง/คนเช็กอินที่ไม่มีผล
export const POST = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const event = await getEventByIdOrSlug(id);
  if (!event) throw new ApiError(404, "not_found", "ไม่พบงาน");
  const role = await roleOf(event.id, runner.id);
  if (!role && !runner.isAdmin) throw new ApiError(403, "forbidden", "เฉพาะทีมงานของงานนี้");
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw new ApiError(400, "bad_request", "ต้องแนบไฟล์ CSV ในฟิลด์ file");
  if (file.size > 5 * 1024 * 1024) throw new ApiError(400, "file_too_large", "ไฟล์ใหญ่เกิน 5 MB");
  const { rows, errors } = parseResultsCsv(await file.text());
  if (rows.length === 0) throw new ApiError(400, "bad_request", `ไม่มีแถวที่ใช้ได้ (${errors.length} แถวผิด)`);
  const result = await applyResults(event, rows);
  return ok({ ...result, errors, summary: await resultsSummary(event.id) });
});

export const GET = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const event = await getEventByIdOrSlug(id);
  if (!event) throw new ApiError(404, "not_found", "ไม่พบงาน");
  const role = await roleOf(event.id, runner.id);
  if (!role && !runner.isAdmin) throw new ApiError(403, "forbidden", "เฉพาะทีมงานของงานนี้");
  return ok({ summary: await resultsSummary(event.id) });
});
