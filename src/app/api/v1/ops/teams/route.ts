import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { parseBody } from "@/lib/validation";
import { createTeam, myTeams } from "@/services/ops-teams";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

// ทีมอาสาของฉัน · สร้างทีมใหม่ (ผู้สร้าง = หัวหน้าทีม)
export const GET = handler(async (req) => ok({ teams: await myTeams((await requireRunner(req)).id) }));

export const POST = handler(async (req) => {
  rateLimit(req, "team-create", 5, 60 * 60_000);
  const runner = await requireRunner(req);
  const body = await parseBody(req, z.object({ name: z.string().trim().min(2, "ตั้งชื่อทีมอย่างน้อย 2 ตัวอักษร").max(80), about: z.string().max(500).nullable().optional() }));
  return ok({ team: await createTeam(runner, body) }, { status: 201 });
});
