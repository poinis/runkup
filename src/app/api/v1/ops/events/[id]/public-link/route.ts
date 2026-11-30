import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { parseBody } from "@/lib/validation";
import { setPublicLink } from "@/services/ops-present";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// POST { enable } — เปิด/ปิดลิงก์นำเสนอสาธารณะ (ปิดแล้วลิงก์เดิมใช้ไม่ได้ทันที)
export const POST = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  const { enable } = await parseBody(req, z.object({ enable: z.boolean() }));
  const token = await setPublicLink(event, enable);
  return ok({ token, url: token ? `${process.env.APP_URL ?? "https://runkup.com"}/ops/p/${token}` : null });
});
