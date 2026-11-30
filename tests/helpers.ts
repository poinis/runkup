import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";

type Harness = { baseUrl: string; databaseUrl: string };

function harness(): Harness {
  const file = path.join(process.cwd(), ".pg-test", "harness.json");
  return JSON.parse(fs.readFileSync(file, "utf8")) as Harness;
}

export const baseUrl = () => harness().baseUrl;

// เรียก API ผ่าน HTTP จริง คืน status + body ที่ parse แล้ว
export async function api<T = unknown>(
  method: string,
  pathname: string,
  body?: unknown,
  init?: { headers?: Record<string, string> },
): Promise<{ status: number; body: T }> {
  const res = await fetch(baseUrl() + pathname, {
    method,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as T };
}

// เข้าถึง DB โดยตรงสำหรับตรวจผล/เตรียมข้อมูล
let pool: Pool | undefined;
export function testDb(): Pool {
  if (!pool) pool = new Pool({ connectionString: harness().databaseUrl, max: 2 });
  return pool;
}

export async function closeTestDb(): Promise<void> {
  await pool?.end();
  pool = undefined;
}

// ล้างข้อมูลทุกตาราง (ยกเว้นตาราง migration) ระหว่าง test
export async function resetDb(): Promise<void> {
  const { rows } = await testDb().query<{ tablename: string }>(
    `select tablename from pg_tables where schemaname = 'public' and tablename <> '__drizzle_migrations'`,
  );
  if (rows.length === 0) return;
  const names = rows.map((r) => `"${r.tablename}"`).join(", ");
  await testDb().query(`truncate ${names} restart identity cascade`);
}
