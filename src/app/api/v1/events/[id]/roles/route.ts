import { z } from "zod";
import { ApiError, handler, ok } from "@/lib/api";
import { parseBody } from "@/lib/validation";
import { getEventByIdOrSlug, requireOrganizer } from "@/services/events";
import { addStaff, listRoles, removeStaff } from "@/services/roles";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function load(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const runner = await requireRunner(req);
  const event = await getEventByIdOrSlug(id);
  if (!event) throw new ApiError(404, "not_found", "ไม่พบงาน");
  await requireOrganizer(event, runner);
  return event;
}

export const GET = handler(async (req, ctx: Ctx) => {
  const event = await load(req, ctx);
  return ok({ roles: await listRoles(event.id) });
});

// POST { handle, role: "staff" | "controller" } — เชิญทีมงาน / ผู้ควบคุมวันงาน (Ops Room)
export const POST = handler(async (req, ctx: Ctx) => {
  const event = await load(req, ctx);
  const { handle, role } = await parseBody(req, z.object({ handle: z.string().trim().min(1).max(30), role: z.enum(["staff", "controller"]).optional() }));
  await addStaff(event, handle, role ?? "staff");
  return ok({ roles: await listRoles(event.id) });
});

export const DELETE = handler(async (req, ctx: Ctx) => {
  const event = await load(req, ctx);
  const { handle } = await parseBody(req, z.object({ handle: z.string().trim().min(1).max(30) }));
  await removeStaff(event, handle);
  return ok({ roles: await listRoles(event.id) });
});
