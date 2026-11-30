import { ApiError, handler, ok } from "@/lib/api";
import { runJobs } from "@/services/jobs";

export const dynamic = "force-dynamic";

// POST /api/v1/internal/jobs — สั่งรัน background jobs ทันที (ต้องมี x-job-secret); ปกติ instrumentation รันเองทุก 5 นาที
export const POST = handler(async (req) => {
  const secret = process.env.JOB_SECRET;
  if (!secret || req.headers.get("x-job-secret") !== secret) throw new ApiError(401, "unauthorized", "job secret ไม่ถูกต้อง");
  return ok(await runJobs());
});
