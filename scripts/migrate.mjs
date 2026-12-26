// Applies the files in netlify/database/migrations that the database does not have yet. For a site with its
// own database (DATABASE_URL); Netlify applies the same files to its own database by itself.
import { readdir, readFile } from "node:fs/promises";
import pg from "pg";
import { importFromNetlify } from "./import-from-netlify.mjs";

const folder = new URL("../netlify/database/migrations/", import.meta.url);
const connectionString = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;

const hostContext = process.env.VERCEL_ENV ?? process.env.CONTEXT;

if (hostContext && hostContext !== "production") {
  console.log("Not a production build: database left unchanged.");
} else if (!connectionString) {
  if (process.env.VERCEL) console.warn("No DATABASE_URL: set it in the project, then deploy again.");
} else {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    // One build at a time; the lock is released when the transaction ends.
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(727001)");
    await client.query("CREATE TABLE IF NOT EXISTS applied_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())");
    const { rows } = await client.query("SELECT name FROM applied_migrations");
    const applied = new Set(rows.map((row) => row.name));
    const names = (await readdir(folder)).filter((file) => file.endsWith(".sql")).sort();
    const migrations = await Promise.all(names.map(async (name) => ({ name, sql: await readFile(new URL(name, folder), "utf8") })));
    for (const { name, sql } of migrations) {
      if (applied.has(name)) continue;
      await client.query(sql);
      await client.query("INSERT INTO applied_migrations (name) VALUES ($1)", [name]);
      console.log(`Applied ${name}`);
    }
    if (process.env.NETLIFY_SOURCE_DATABASE_URL) await importFromNetlify(client, migrations);
    await client.query("COMMIT");
  } finally {
    await client.end();
  }
}
