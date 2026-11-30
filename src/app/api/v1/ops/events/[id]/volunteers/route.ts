import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { loadOps } from "@/lib/ops-api";
import { parseBody } from "@/lib/validation";
import { listApplications, openPositions, saveVolunteerSettings, settingsOf } from "@/services/ops-volunteer";
import { eventTeams } from "@/services/ops-teams";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// GET — ตั้งค่า + ตำแหน่ง + ใบสมัคร (ผู้ควบคุมเห็นได้แต่ไม่มีคะแนน/เงิน)
export const GET = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event, access } = await loadOps(req, id, "view");
  const [positions, applications, teams] = await Promise.all([openPositions(event.id), listApplications(event, access === "organizer" ? "organizer" : "controller"), eventTeams(event.id)]);
  return ok({ settings: settingsOf(event), positions, applications, teams, teamInvite: access === "organizer" ? event.opsTeamInvite : null });
});

// PUT — ตั้งค่าการรับอาสา (ผู้จัด)
export const PUT = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const { event } = await loadOps(req, id, "plan");
  const body = await parseBody(
    req,
    z.object({
      open: z.boolean().optional(),
      auto: z.boolean().optional(),
      cancelHours: z.number().int().min(0).max(720).optional(),
      info: z.string().max(2000).nullable().optional(),
      pay: z.number().int().min(0).max(100_000).nullable().optional(),
    }),
  );
  return ok({ settings: await saveVolunteerSettings(event, body) });
});
