import { ApiError, handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { importCrew } from "@/services/ops-crew";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// POST multipart: file (.xlsx / .csv) + team (ฝ่ายตั้งต้นเมื่อไฟล์ไม่มีคอลัมน์ฝ่าย)
export const POST = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw new ApiError(400, "bad_request", "แนบไฟล์ .xlsx หรือ .csv ในฟิลด์ file");
  if (file.size > 10_000_000) throw new ApiError(400, "bad_request", "ไฟล์ใหญ่เกิน 10 MB");
  const team = String(form?.get("team") ?? "volunteer");
  const report = await importCrew(event.id, { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }, team);
  return ok({ report });
});
