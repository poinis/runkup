import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { handler } from "@/lib/api";
import { readSigned } from "@/lib/signed-cookie";
import { runnerFromToken, SESSION_COOKIE } from "@/services/sessions";
import { linkStrava, STRAVA_STATE_COOKIE, syncStrava } from "@/services/strava";

export const dynamic = "force-dynamic";

type StateCookie = { state: string; next: string; runnerId: number };

function appUrl(path: string): string {
  return new URL(path, process.env.APP_URL ?? "http://localhost:3140").toString();
}

// GET /api/v1/auth/strava/callback?code&scope&state — ผูกบัญชี แล้วซิงก์ย้อนหลัง 30 วันทันที
export const GET = handler(async (req) => {
  const url = new URL(req.url);
  const store = await cookies();
  const saved = readSigned<StateCookie>(store.get(STRAVA_STATE_COOKIE)?.value);
  const clear = (res: NextResponse) => {
    res.cookies.set({ name: STRAVA_STATE_COOKIE, value: "", path: "/", maxAge: 0 });
    return res;
  };
  const fail = (code: string) => clear(NextResponse.redirect(appUrl(`/me/activities?strava_error=${code}`), 302));

  if (!saved || url.searchParams.get("state") !== saved.state) return fail("state");
  if (url.searchParams.get("error")) return fail("denied");
  const current = await runnerFromToken(store.get(SESSION_COOKIE)?.value);
  if (!current || current.id !== saved.runnerId) return fail("unauthorized");

  try {
    const link = await linkStrava(current.id, url.searchParams.get("code") ?? "", url.searchParams.get("scope") ?? "");
    const r = await syncStrava(link).catch((e) => {
      console.error("strava initial sync", e);
      return { imported: 0, skipped: 0 };
    });
    return clear(NextResponse.redirect(appUrl(`${saved.next || "/me/activities"}?strava=linked&imported=${r.imported}`), 302));
  } catch (err) {
    console.error("strava callback", err);
    const code = (err as { code?: string }).code;
    return fail(code === "strava_taken" ? "taken" : code === "strava_scope" ? "scope" : "failed");
  }
});
