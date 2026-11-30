import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

// Pool เดียวต่อ process (Next dev จะ reload โมดูล จึงเก็บไว้บน globalThis)
const g = globalThis as unknown as { __runkupPool?: Pool };

function getPool(): Pool {
  if (!g.__runkupPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    g.__runkupPool = new Pool({ connectionString: url, max: 10 });
  }
  return g.__runkupPool;
}

export const db = drizzle({ client: getPool(), schema });
export type Db = typeof db;
export { schema };
