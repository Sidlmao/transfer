import { Pool, type QueryResultRow } from "pg";

declare global {
  // eslint-disable-next-line no-var
  var __pgPool: Pool | undefined;
}

function makePool(): Pool {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const noSsl = /localhost|127\.0\.0\.1/.test(url) || process.env.DATABASE_SSL === "disable";
  return new Pool({
    connectionString: url,
    ssl: noSsl ? undefined : { rejectUnauthorized: false },
    max: 4, // serverless: keep per-instance connections small; use Supabase's pooler string
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 8_000,
  });
}

export function pool(): Pool {
  if (!globalThis.__pgPool) globalThis.__pgPool = makePool();
  return globalThis.__pgPool;
}

export async function query<T extends QueryResultRow>(text: string, params: unknown[] = []): Promise<T[]> {
  const res = await pool().query<T>(text, params);
  return res.rows;
}
