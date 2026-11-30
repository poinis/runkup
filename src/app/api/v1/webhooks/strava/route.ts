import { NextResponse } from "next/server";
import { handler, ok } from "@/lib/api";
import { handleStravaEvent, type StravaEvent } from "@/services/strava";

export const dynamic = "force-dynamic";

// Strava Webhook — https://developers.strava.com/docs/webhooks/
// GET: ยืนยัน subscription (hub.challenge) ด้วย STRAVA_VERIFY_TOKEN
export const GET = handler(async (req) => {
  const url = new URL(req.url);
  const expected = process.env.STRAVA_VERIFY_TOKEN ?? "runkup";
  if (url.searchParams.get("hub.mode") !== "subscribe" || url.searchParams.get("hub.verify_token") !== expected) {
    return NextResponse.json({ error: "verify token mismatch" }, { status: 403 });
  }
  return NextResponse.json({ "hub.challenge": url.searchParams.get("hub.challenge") });
});

// POST: event — ต้องตอบ 200 ภายใน 2 วิ จึงประมวลผลแบบไม่รอ (ยกเว้น STRAVA_WEBHOOK_SYNC=1 ในเทสต์)
export const POST = handler(async (req) => {
  const ev = (await req.json().catch(() => null)) as StravaEvent | null;
  if (!ev || !ev.object_type || !ev.aspect_type) return ok({ ignored: true });
  if (process.env.STRAVA_WEBHOOK_SYNC === "1") return ok({ result: await handleStravaEvent(ev) });
  void handleStravaEvent(ev).catch((e) => console.error("strava webhook", e));
  return ok({ queued: true });
});
