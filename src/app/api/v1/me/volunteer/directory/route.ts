import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { parseBody } from "@/lib/validation";
import { directoryConsent, setDirectoryConsent } from "@/services/ops-directory";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// ความยินยอมให้ทีมอาสาเห็นโปรไฟล์อาสา (เปิด/ปิดเองได้ทุกเมื่อ)
export const GET = handler(async (req) => ok(await directoryConsent((await requireRunner(req)).id)));

export const PUT = handler(async (req) => {
  const runner = await requireRunner(req);
  const { on } = await parseBody(req, z.object({ on: z.boolean() }));
  return ok(await setDirectoryConsent(runner.id, on));
});
