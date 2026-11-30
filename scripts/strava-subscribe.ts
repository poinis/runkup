// สมัคร/ดู/ลบ Strava webhook subscription (ทำครั้งเดียวต่อแอป) — ต้องมี STRAVA_CLIENT_ID/SECRET, APP_URL, STRAVA_VERIFY_TOKEN ใน .env
// ใช้: npx tsx scripts/strava-subscribe.ts [list|create|delete]
import "dotenv/config";

const id = process.env.STRAVA_CLIENT_ID;
const secret = process.env.STRAVA_CLIENT_SECRET;
const appUrl = process.env.APP_URL ?? "http://localhost:3140";
const verify = process.env.STRAVA_VERIFY_TOKEN ?? "runkup";
if (!id || !secret) {
  console.error("STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET not set");
  process.exit(1);
}
const base = "https://www.strava.com/api/v3/push_subscriptions";
const cmd = process.argv[2] ?? "list";

async function main() {
  if (cmd === "list") {
    const r = await fetch(`${base}?client_id=${id}&client_secret=${secret}`);
    console.log(r.status, await r.text());
  } else if (cmd === "create") {
    const body = new URLSearchParams({ client_id: id!, client_secret: secret!, callback_url: `${appUrl}/api/v1/webhooks/strava`, verify_token: verify });
    const r = await fetch(base, { method: "POST", body });
    console.log(r.status, await r.text());
  } else if (cmd === "delete") {
    const r = await fetch(`${base}?client_id=${id}&client_secret=${secret}`);
    const subs = (await r.json()) as { id: number }[];
    for (const s of subs) {
      const d = await fetch(`${base}/${s.id}?client_id=${id}&client_secret=${secret}`, { method: "DELETE" });
      console.log("deleted", s.id, d.status);
    }
  }
}
main();
