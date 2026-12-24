// Copies the live content from Netlify once, for the move to Vercel. It only reads from Netlify.
import { getStore } from "@netlify/blobs";
import { put } from "@vercel/blob";
import pg from "pg";

/** The newest migration the live Netlify site has run. Later ones run again on top of the copied content. */
export const LAST_LIVE_MIGRATION = "20261222120000_import_old_services.sql";

const MARKER = "imported-from-netlify";
const TABLES = ["entries", "redirects", "settings", "media", "contacts", "subscribers", "pageviews", "users"];
const NUMBERED = ["entries", "contacts", "subscribers", "pageviews", "users"];

/** Replaces the content of the database behind `target`, which must be inside a transaction. */
export async function importFromNetlify(target) {
  const done = await target.query("SELECT 1 FROM applied_migrations WHERE name = $1", [MARKER]);
  if (done.rows.length > 0) return;

  const source = new pg.Client({ connectionString: process.env.NETLIFY_SOURCE_DATABASE_URL });
  await source.connect();
  try {
    await source.query("BEGIN READ ONLY");
    for (const table of TABLES) {
      const { rows } = await source.query(`SELECT COALESCE(jsonb_agg(t), '[]')::text AS data, COUNT(*)::int AS count FROM ${table} t`);
      await target.query(`DELETE FROM ${table}`);
      await target.query(`INSERT INTO ${table} SELECT * FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)`, [rows[0].data]);
      console.log(`Copied ${rows[0].count} rows of ${table}`);
    }
  } finally {
    await source.end();
  }
  for (const table of NUMBERED) {
    await target.query(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), (SELECT COALESCE(MAX(id), 0) + 1 FROM ${table}), false)`);
  }
  await copyPictures(target);
  await target.query("DELETE FROM applied_migrations WHERE name > $1 AND name LIKE '2%'", [LAST_LIVE_MIGRATION]);
  await target.query("INSERT INTO applied_migrations (name) VALUES ($1)", [MARKER]);
}

async function copyPictures(target) {
  const { rows } = await target.query("SELECT key FROM media ORDER BY created_at");
  if (rows.length === 0) return;
  const { NETLIFY_SOURCE_SITE_ID: siteID, NETLIFY_SOURCE_TOKEN: token } = process.env;
  if (!siteID || !token) throw new Error("Set NETLIFY_SOURCE_SITE_ID and NETLIFY_SOURCE_TOKEN to copy the uploaded pictures.");
  const store = getStore({ name: "media", siteID, token });
  let copied = 0;
  for (const { key } of rows) {
    for (const file of [`${key}.webp`, `${key}-sm.webp`]) {
      const data = await store.get(file, { type: "arrayBuffer" });
      if (!data) {
        console.warn(`Netlify no longer has ${file}`);
        continue;
      }
      await put(`media/${file}`, data, { access: "public", contentType: "image/webp", addRandomSuffix: false, allowOverwrite: true });
      copied++;
    }
  }
  console.log(`Copied ${copied} picture files`);
}
