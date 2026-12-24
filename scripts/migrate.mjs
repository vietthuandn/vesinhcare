// Applies the files in netlify/database/migrations that the database does not have yet. Runs in the Vercel build;
// Netlify applies the same files by itself.
import { readdir, readFile } from "node:fs/promises";
import pg from "pg";
import { importFromNetlify, LAST_LIVE_MIGRATION } from "./import-from-netlify.mjs";

const folder = new URL("../netlify/database/migrations/", import.meta.url);
const connectionString = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;

async function apply(client, names) {
  const { rows } = await client.query("SELECT name FROM applied_migrations");
  const applied = new Set(rows.map((row) => row.name));
  for (const name of names) {
    if (applied.has(name)) continue;
    await client.query(await readFile(new URL(name, folder), "utf8"));
    await client.query("INSERT INTO applied_migrations (name) VALUES ($1)", [name]);
    console.log(`Applied ${name}`);
  }
}

if (process.env.VERCEL && process.env.VERCEL_ENV !== "production") {
  console.log("Not a production build: database left unchanged.");
} else if (!connectionString) {
  console.warn("No DATABASE_URL: connect a database to the project, then deploy again.");
} else {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    // One build at a time; the lock is released when the transaction ends.
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(727001)");
    await client.query("CREATE TABLE IF NOT EXISTS applied_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())");
    const files = (await readdir(folder)).filter((file) => file.endsWith(".sql")).sort();
    await apply(client, files.filter((name) => name <= LAST_LIVE_MIGRATION));
    if (process.env.NETLIFY_SOURCE_DATABASE_URL) await importFromNetlify(client);
    await apply(client, files);
    await client.query("COMMIT");
  } finally {
    await client.end();
  }
}
