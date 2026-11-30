import { and, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, schema } from "@/db";
import { ApiError } from "@/lib/api";
import { hashToken, newSessionToken } from "@/lib/crypto";
import { getRunnerById, type RunnerRow } from "./runners";

const { sessions } = schema;

export const SESSION_COOKIE = "rk_session";
const SESSION_DAYS = 30;

export async function createSession(runnerId: number): Promise<{ token: string; expiresAt: Date }> {
  const { token, tokenHash } = newSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.insert(sessions).values({ tokenHash, runnerId, expiresAt });
  return { token, expiresAt };
}

export async function revokeSession(token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
}

// ดึง token จาก Authorization: Bearer หรือ cookie
export async function tokenFromRequest(req: Request): Promise<string | undefined> {
  const auth = req.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value;
}

export async function runnerFromToken(token: string | undefined): Promise<RunnerRow | undefined> {
  if (!token) return undefined;
  const rows = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  const s = rows[0];
  if (!s) return undefined;
  return getRunnerById(s.runnerId);
}

// ใช้ใน route handler ที่ต้องล็อกอิน
export async function requireRunner(req: Request): Promise<RunnerRow> {
  const runner = await runnerFromToken(await tokenFromRequest(req));
  if (!runner) throw new ApiError(401, "unauthorized", "กรุณาเข้าสู่ระบบ");
  if (runner.suspendedAt) throw new ApiError(403, "account_suspended", "บัญชีนี้ถูกระงับ ติดต่อ RunKup");
  return runner;
}

// ใช้ใน server component (ไม่มี req)
export async function currentRunner(): Promise<RunnerRow | undefined> {
  const store = await cookies();
  return runnerFromToken(store.get(SESSION_COOKIE)?.value);
}

export function sessionCookieOptions(expiresAt: Date) {
  return {
    name: SESSION_COOKIE,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  };
}
