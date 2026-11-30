// ยก Postgres (embedded) สำหรับ dev ในเครื่องที่ไม่มี Postgres ติดตั้ง
// ใช้: npm run db:dev   แล้วตั้ง DATABASE_URL=postgres://runkup:runkup@127.0.0.1:54328/runkup_dev ใน .env
import EmbeddedPostgres from "embedded-postgres";
import path from "node:path";
import fs from "node:fs";

const dir = path.join(process.cwd(), ".pg-dev");
const pg = new EmbeddedPostgres({ databaseDir: dir, user: "runkup", password: "runkup", port: 54328, persistent: true, initdbFlags: ["--encoding=UTF8", "--locale=C"] });

async function main() {
  if (!fs.existsSync(path.join(dir, "PG_VERSION"))) await pg.initialise();
  await pg.start();
  try {
    await pg.createDatabase("runkup_dev");
  } catch {
    /* มีแล้ว */
  }
  console.log("dev Postgres ready: postgres://runkup:runkup@127.0.0.1:54328/runkup_dev (Ctrl+C to stop)");
  const stop = async () => {
    await pg.stop();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
