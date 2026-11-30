import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { parseBody } from "@/lib/validation";
import { createShareLink, listShareLinks, SHARE_PAGE_KEYS } from "@/services/ops-share";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// ลิงก์ดูอย่างเดียว (ผู้จัด)
export const GET = handler(async (req, ctx: Ctx) => {
  const { event } = await loadOps(req, (await ctx.params).id, "plan");
  return ok({ links: await listShareLinks(event.id) });
});

export const POST = handler(async (req, ctx: Ctx) => {
  const { event, runner } = await loadOps(req, (await ctx.params).id, "plan");
  const body = await parseBody(
    req,
    z.object({
      label: z.string().trim().min(1, "ตั้งชื่อลิงก์ เช่น ผู้สนับสนุน หรือ ทีมส่งน้ำ").max(60),
      pages: z.array(z.enum(SHARE_PAGE_KEYS as [string, ...string[]])).min(1, "เลือกอย่างน้อย 1 หน้า"),
      teams: z.array(z.string().max(30)).max(20).nullable().optional(),
    }),
  );
  return ok({ link: await createShareLink(event, runner.id, { label: body.label, pages: body.pages, teams: body.teams ?? null }) }, { status: 201 });
});
