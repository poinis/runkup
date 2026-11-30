// Test harness: Postgres จริง (embedded) + Next.js จริง (child process) ยิงผ่าน HTTP
// seam เดียวของโปรเจกต์คือ /api/v1/* ↔ Postgres — ไม่ mock DB
import EmbeddedPostgres from "embedded-postgres";
import { spawn, execSync, type ChildProcess } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { runMigrations } from "../src/db/migrate";

const PG_PORT = 54329;
const APP_PORT = 3141;
// cluster ทดสอบอยู่นอกโฟลเดอร์โปรเจกต์ (OneDrive/Defender สแกนไฟล์ DB ทำให้ Postgres ค้างเป็นนาที) — override ได้ด้วย RUNKUP_PG_TEST_DIR
const PG_DIR = process.env.RUNKUP_PG_TEST_DIR ?? path.join(os.tmpdir(), "runkup-pg-test");
// ไฟล์สถานะ harness ยังอยู่ในโปรเจกต์ (helpers.ts อ่านจากตรงนี้)
const STATE_DIR = path.join(process.cwd(), ".pg-test");
const STATE_FILE = path.join(STATE_DIR, "harness.json");

async function waitFor(url: string, timeoutMs: number): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* ยังไม่ขึ้น */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`server at ${url} did not become ready in ${timeoutMs}ms`);
}

function killTree(child: ChildProcess): void {
  if (!child.pid) return;
  if (process.platform === "win32") {
    try {
      execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: "ignore" });
    } catch {
      /* ตายไปแล้ว */
    }
  } else {
    child.kill("SIGTERM");
  }
}

export default async function setup() {
  // 1) Postgres
  const pg = new EmbeddedPostgres({
    databaseDir: PG_DIR,
    user: "runkup",
    password: "runkup",
    port: PG_PORT,
    persistent: false,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    // ทดสอบไม่ต้องทนทานต่อไฟดับ: ปิด fsync ให้เร็วและไม่ค้างกับดิสก์
    postgresFlags: ["-c", "fsync=off", "-c", "synchronous_commit=off", "-c", "full_page_writes=off"],
  });
  if (!fs.existsSync(path.join(PG_DIR, "PG_VERSION"))) await pg.initialise();
  await pg.start();
  try {
    await pg.createDatabase("runkup_test");
  } catch {
    /* มีอยู่แล้ว */
  }
  const databaseUrl = `postgres://runkup:runkup@127.0.0.1:${PG_PORT}/runkup_test`;
  await runMigrations(databaseUrl);

  fs.mkdirSync(STATE_DIR, { recursive: true });
  // 2) Next.js dev เป็น child process (ให้ file watcher ตายพร้อม process)
  const nextBin = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
  const app = spawn(process.execPath, [nextBin, "dev", "-p", String(APP_PORT), "-H", "127.0.0.1"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      NODE_ENV: "development",
      ENCRYPTION_KEY: "0".repeat(64), // key ทดสอบเท่านั้น
      NEXT_DIST_DIR: ".next-test",
      LINE_MOCK: "1",
      GOOGLE_MOCK: "1",
      STRAVA_MOCK: "1",
      OSM_MOCK: "1",
      STRAVA_WEBHOOK_SYNC: "1",
      STRAVA_VERIFY_TOKEN: "runkup-test",
      NOTIFY_MOCK: "1",
      RATE_LIMIT: "test-only",
      JOB_SECRET: "test-job-secret",
      DISABLE_JOBS: "1",
      SOCIAL_QUIET_HOURS: "off",
      SOCIAL_DIGEST_DELAY_MIN: "0",
      UPLOAD_DIR: path.join(PG_DIR, "uploads"),
      APP_URL: `http://127.0.0.1:${APP_PORT}`,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  // ต้องระบาย stdout ของ next เสมอ — ถ้าปล่อยให้ pipe เต็ม (64KB) เซิร์ฟเวอร์ทดสอบจะค้างทั้งตัว
  // (เคยทำให้เทสต์ timeout 30 วิทีละหลายไฟล์); เก็บเป็น log ไว้ดูได้ที่ .pg-test/next-dev.log
  const devLog = fs.createWriteStream(path.join(STATE_DIR, "next-dev.log"));
  app.stdout?.on("data", (d) => devLog.write(d));
  app.stderr?.on("data", (d) => {
    const s = String(d);
    devLog.write(d);
    if (!/Fast Refresh|Compiled|GET \//.test(s)) process.stderr.write(s);
  });
  const baseUrl = `http://127.0.0.1:${APP_PORT}`;
  try {
    await waitFor(`${baseUrl}/api/v1/health`, 90_000);
  } catch (err) {
    killTree(app);
    await pg.stop();
    throw err;
  }
  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify({ baseUrl, databaseUrl }));

  return async () => {
    killTree(app);
    await pg.stop();
  };
}
