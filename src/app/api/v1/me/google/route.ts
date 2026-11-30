import { handler, ok } from "@/lib/api";
import { googleIdentityOf, unlinkGoogle } from "@/services/google-auth";
import { requireRunner } from "@/services/sessions";

export const dynamic = "force-dynamic";

export const GET = handler(async (req) => {
  const runner = await requireRunner(req);
  return ok({ linked: Boolean(await googleIdentityOf(runner.id)) });
});

// ถอด Google ออกจากบัญชี (ต้องมีอีเมล/รหัสผ่าน หรือ LINE อยู่)
export const DELETE = handler(async (req) => {
  const runner = await requireRunner(req);
  await unlinkGoogle(runner.id);
  return ok({ linked: false });
});
