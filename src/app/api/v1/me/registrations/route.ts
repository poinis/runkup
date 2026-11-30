import { handler, ok } from "@/lib/api";
import { listMyRegistrations } from "@/services/registrations";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

export const GET = handler(async (req) => {
  const runner = await requireRunner(req);
  return ok({ registrations: await listMyRegistrations(runner.id) });
});
