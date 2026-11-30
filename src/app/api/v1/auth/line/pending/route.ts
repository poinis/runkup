import { cookies } from "next/headers";
import { handler, ok } from "@/lib/api";
import type { LineProfile } from "@/lib/line";
import { readSigned } from "@/lib/signed-cookie";
import { LINE_PENDING_COOKIE } from "@/services/line-auth";

export const dynamic = "force-dynamic";

// GET /api/v1/auth/line/pending — โปรไฟล์ LINE ที่รอสมัคร (ให้ฟอร์มสมัครเติมชื่อเล่น)
export const GET = handler(async () => {
  const store = await cookies();
  const profile = readSigned<LineProfile>(store.get(LINE_PENDING_COOKIE)?.value);
  return ok({ pending: profile ? { displayName: profile.displayName, pictureUrl: profile.pictureUrl ?? null } : null });
});
