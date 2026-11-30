import { handler, ok } from "@/lib/api";
import { lineIdentityOf, unlinkLine } from "@/services/line-auth";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

export const GET = handler(async (req) => {
  const runner = await requireRunner(req);
  return ok({ linked: Boolean(await lineIdentityOf(runner.id)) });
});

// ถอด LINE ออกจากบัญชี (ต้องมีอีเมล/รหัสผ่านอยู่)
export const DELETE = handler(async (req) => {
  const runner = await requireRunner(req);
  await unlinkLine(runner.id);
  return ok({ linked: false });
});
