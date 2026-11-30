import "dotenv/config";
import { sql } from "drizzle-orm";
import { db } from "../src/db";

// ตั้ง/ถอด RunKup Admin ตาม handle: npm run admin:grant -- <handle> [--revoke]
const handle = process.argv[2];
const revoke = process.argv.includes("--revoke");
if (!handle) {
  console.error("usage: npm run admin:grant -- <handle> [--revoke]");
  process.exit(1);
}
db.execute(sql`update runners set is_admin = ${!revoke}, updated_at = now() where lower(handle) = ${handle.toLowerCase()} returning runner_id, handle`)
  .then((r) => {
    const rows = r.rows as { runner_id: string; handle: string }[];
    if (!rows.length) {
      console.error(`ไม่พบ handle "${handle}"`);
      process.exit(1);
    }
    console.log(`${revoke ? "revoked" : "granted"} admin: ${rows[0].runner_id} @${rows[0].handle}`);
    process.exit(0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
