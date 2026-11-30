import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { deleteFile, saveImage } from "@/lib/uploads";
import { parseBody } from "@/lib/validation";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { myBank, saveMyBank } from "@/services/ops-volunteer";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// บัญชีรับค่าตอบแทนอาสา (เห็นเฉพาะผู้จัดงานที่ยืนยันให้เป็นอาสา)
export const GET = handler(async (req) => ok({ bank: await myBank((await requireRunner(req)).id) }));

export const PUT = handler(async (req) => {
  const runner = await requireRunner(req);
  const body = await parseBody(req, z.object({ name: z.string().max(60).nullable().optional(), account: z.string().max(40).nullable().optional(), holder: z.string().max(100).nullable().optional() }));
  return ok({ bank: await saveMyBank(runner.id, body) });
});

async function currentQr(runnerId: number) {
  const [p] = await db.select({ q: schema.runnerPrivate.bankQrPath }).from(schema.runnerPrivate).where(eq(schema.runnerPrivate.runnerId, runnerId)).limit(1);
  return p?.q ?? null;
}

// POST multipart "qr" — รูป QR รับเงิน (แทนที่ของเดิม)
export const POST = handler(async (req) => {
  rateLimit(req, "upload", LIMITS.upload.limit, LIMITS.upload.windowMs);
  const runner = await requireRunner(req);
  const form = await req.formData().catch(() => null);
  const file = form?.get("qr");
  if (!(file instanceof File)) throw new ApiError(400, "bad_request", "ต้องแนบรูปในฟิลด์ qr");
  const old = await currentQr(runner.id);
  const rel = await saveImage(file, `bankqr/${runner.id}`);
  const bank = await saveMyBank(runner.id, { qrPath: rel });
  if (old) await deleteFile(old);
  return ok({ bank });
});

export const DELETE = handler(async (req) => {
  const runner = await requireRunner(req);
  const old = await currentQr(runner.id);
  const bank = await saveMyBank(runner.id, { qrPath: null });
  if (old) await deleteFile(old);
  return ok({ bank });
});
