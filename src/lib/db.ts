import { getConnectionString, getDatabase } from "@netlify/database";
import { attachDatabasePool } from "@vercel/functions";
import pg from "pg";

type Query = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;

let current: { url: string; pool: pg.Pool } | undefined;

/** True when the site has its own Postgres, such as Neon, that works with any host. Otherwise it uses Netlify's. */
export const hasOwnDatabase = () => Boolean(process.env.DATABASE_URL);

function ownPool(connectionString: string): pg.Pool {
  const pool = new pg.Pool({ connectionString, max: 5 });
  if (process.env.VERCEL) attachDatabasePool(pool);
  return pool;
}

/** getDatabase() opens a new pool on every call, so one is kept until the host hands out another connection string. */
function getPool(): pg.Pool {
  const url = process.env.DATABASE_URL || getConnectionString();
  if (current?.url !== url) {
    const pool = hasOwnDatabase() ? ownPool(url) : (getDatabase().pool as pg.Pool);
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

/** Runs several queries that must all succeed or all be undone. */
export async function transaction(work: (query: Query) => Promise<void>): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await work(async <T,>(text: string, params: unknown[] = []) => (await client.query(text, params)).rows as T[]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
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
