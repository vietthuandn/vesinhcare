import { getDatabase } from "@netlify/database";

/** Runs one parameterised query and returns its rows. */
export async function query<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const pool = getDatabase().pool as { query(text: string, params: unknown[]): Promise<{ rows: unknown[] }> };
  return (await pool.query(text, params)).rows as T[];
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
