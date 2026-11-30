import { sql } from "drizzle-orm";
import { db } from "@/db";
import { handler, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

export const GET = handler(async () => {
  let dbOk = false;
  try {
    await db.execute(sql`select 1`);
    dbOk = true;
  } catch (err) {
    console.error("health: db check failed", err);
  }
  return ok({ ok: dbOk, db: dbOk, version: process.env.npm_package_version ?? "dev" }, { status: dbOk ? 200 : 503 });
});
