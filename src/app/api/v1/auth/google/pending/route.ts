import { cookies } from "next/headers";
import { handler, ok } from "@/lib/api";
import type { GoogleProfile } from "@/lib/google";
import { readSigned } from "@/lib/signed-cookie";
import { GOOGLE_PENDING_COOKIE } from "@/services/google-auth";

export const dynamic = "force-dynamic";

// GET /api/v1/auth/google/pending — โปรไฟล์ Google ที่รอสมัคร (ให้ฟอร์มสมัครเติมชื่อเล่น/อีเมล)
export const GET = handler(async () => {
  const store = await cookies();
  const profile = readSigned<GoogleProfile>(store.get(GOOGLE_PENDING_COOKIE)?.value);
  return ok({
    pending: profile ? { displayName: profile.displayName, pictureUrl: profile.pictureUrl ?? null, email: profile.emailVerified ? (profile.email ?? null) : null } : null,
  });
});
