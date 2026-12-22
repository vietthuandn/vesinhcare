import { getConnectionString, getDatabase } from "@netlify/database";

interface Pool {
  query(text: string, params: unknown[]): Promise<{ rows: unknown[] }>;
  on(event: "error", listener: (error: Error) => void): unknown;
}

let current: { url: string; pool: Pool } | undefined;

/** getDatabase() opens a new pool on every call, so one is kept until Netlify hands out another connection string. */
function getPool(): Pool {
  const url = getConnectionString();
  if (current?.url !== url) {
    const pool = getDatabase().pool as Pool;
    // The database closes idle connections. Without a listener that would crash the function.
    pool.on("error", (error) => console.warn("Idle database connection closed:", error.message));
    current = { url, pool };
  }
  return current.pool;
}

/** Runs one parameterised query and returns its rows. */
export async function query<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  return (await getPool().query(text, params)).rows as T[];
}

/** Counts a hit for `key` and reports whether it is still within `limit` per window. */
export async function withinLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const [row] = await query<{ hits: number }>(
    `INSERT INTO rate_limits (key, hits, resets_at) VALUES ($1, 1, NOW() + make_interval(secs => $2))
     ON CONFLICT (key) DO UPDATE SET
       hits = CASE WHEN rate_limits.resets_at < NOW() THEN 1 ELSE rate_limits.hits + 1 END,
       resets_at = CASE WHEN rate_limits.resets_at < NOW() THEN EXCLUDED.resets_at ELSE rate_limits.resets_at END
     RETURNING hits`,
    [key, windowSeconds],
  );
  return row.hits <= limit;
}
