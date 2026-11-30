import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { parseBody } from "@/lib/validation";
import { addMember, requireTeam } from "@/services/ops-teams";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// POST { handle, role } — เพิ่ม/เปลี่ยนบทบาททีมงาน (หัวหน้าทีม)
export const POST = handler(async (req, ctx: { params: Promise<{ teamId: string }> }) => {
  const { team } = await requireTeam(Number((await ctx.params).teamId), await requireRunner(req), "leader");
  const body = await parseBody(req, z.object({ handle: z.string().trim().min(1).max(40), role: z.enum(["leader", "staff"]).default("staff") }));
  await addMember(team.id, body.handle, body.role);
  return ok({ done: true }, { status: 201 });
});
