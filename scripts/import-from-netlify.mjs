// Brings over, once, what was written on the live Netlify site: new articles, edits, uploads, settings and messages.
// It only reads from Netlify, and it can run while the Vercel site is already in use: anything edited there stays.
//
// Both sites start from the same migrations, so those tell who changed what. A row that Netlify changed and Vercel did
// not takes Netlify's version. When both changed it, Vercel's version stays and the log names it.
import { getStore } from "@netlify/blobs";
import { put } from "@vercel/blob";
import pg from "pg";

/** The newest migration the live Netlify site has run. */
const LAST_LIVE_MIGRATION = "20261222120000_import_old_services.sql";

const MARKER = "imported-from-netlify";
const FIELDS = [
  "slug", "title", "excerpt", "body", "cover", "gallery", "status", "featured", "sort", "meta_title", "meta_description",
  "extra", "expires_on",
];
const JSON_FIELDS = new Set(["gallery", "extra"]);
const FOLDERS = { post: "tin-tuc", service: "dich-vu", product: "san-pham", project: "cong-trinh", job: "tuyen-dung" };
// Articles pasted from this preview kept its address in their pictures. The same files are part of this site.
const PREVIEW = "https://deploy-preview-11--vesinhcare.netlify.app/";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const content = (row) => FIELDS.map((field) => row[field]);
const address = (row) => `/${FOLDERS[row.type]}/${row.slug}`;
const titleKey = (row) => `${row.type}:${row.title.trim().replace(/\s+/g, " ").toLowerCase()}`;
const byAddress = (rows) => new Map(rows.map((row) => [address(row), row]));

async function readRows(client, table) {
  const { rows } = await client.query(`SELECT to_jsonb(t) AS row FROM ${table} t`);
  return rows.map(({ row }) => row);
}

/** What the site looks like right after some migrations, before anyone edits it. Built in a schema that is dropped again. */
async function untouchedContent(target, migrations) {
  await target.query("CREATE SCHEMA untouched");
  await target.query("SET LOCAL search_path TO untouched");
  for (const { sql } of migrations) await target.query(sql);
  const result = { entries: await readRows(target, "entries"), settings: await readRows(target, "settings") };
  await target.query("SET LOCAL search_path TO DEFAULT");
  await target.query("DROP SCHEMA untouched CASCADE");
  return result;
}

/**
 * `target` must be inside a transaction and have every migration applied.
 * `migrations` is the list of all of them, in order: { name, sql }.
 */
export async function importFromNetlify(target, migrations) {
  const done = await target.query("SELECT 1 FROM applied_migrations WHERE name = $1", [MARKER]);
  if (done.rows.length > 0) return;

  const before = await untouchedContent(target, migrations.filter(({ name }) => name <= LAST_LIVE_MIGRATION));
  const latest = await untouchedContent(target, migrations);

  const source = new pg.Client({ connectionString: process.env.NETLIFY_SOURCE_DATABASE_URL });
  await source.connect();
  const live = {};
  try {
    await source.query("BEGIN READ ONLY");
    for (const table of ["entries", "settings", "redirects", "media", "contacts", "subscribers", "pageviews"]) {
      live[table] = await readRows(source, table);
    }
  } finally {
    await source.end();
  }

  await mergeEntries(target, live, before.entries, latest.entries);
  await mergeSettings(target, live.settings, before.settings, latest.settings);
  await addRows(target, "media", live.media);
  await addRows(target, "subscribers", live.subscribers);
  await addRows(target, "contacts", live.contacts);
  await addRows(target, "pageviews", live.pageviews);
  await copyPictures(live.media);
  await target.query("INSERT INTO applied_migrations (name) VALUES ($1)", [MARKER]);
}

async function mergeEntries(target, live, beforeRows, latestRows) {
  const liveRows = live.entries.map((row) => ({
    ...row,
    body: row.body.replaceAll(PREVIEW, "/"),
    cover: row.cover.replaceAll(PREVIEW, "/"),
    gallery: row.gallery.map((item) => ({ ...item, image: (item.image ?? "").replaceAll(PREVIEW, "/") })),
  }));
  const liveRedirects = new Map(live.redirects.map((row) => [row.from_path, row.to_path]));
  const [here, latest, liveByAddress] = [byAddress(await readRows(target, "entries")), byAddress(latestRows), byAddress(liveRows)];
  const redirectsHere = new Map((await readRows(target, "redirects")).map((row) => [row.from_path, row.to_path]));
  const byTitle = new Map([...here.values()].map((row) => [titleKey(row), row]));
  const untouched = (row) => latest.has(address(row)) && same(content(latest.get(address(row))), content(row));
  const handled = new Set();
  const count = { updated: 0, added: 0, removed: 0, kept: 0 };

  const keep = (row) => {
    count.kept++;
    console.log(`Kept the Vercel version of ${address(row)}: it was changed on both sites`);
  };
  const update = async (row, next) => {
    const sets = FIELDS.map((field, index) => `${field} = $${index + 2}`).join(", ");
    const values = FIELDS.map((field) => (JSON_FIELDS.has(field) ? JSON.stringify(next[field]) : next[field]));
    await target.query(`UPDATE entries SET ${sets}, published_at = $${FIELDS.length + 2}, updated_at = NOW() WHERE id = $1`, [
      row.id, ...values, next.published_at,
    ]);
    count.updated++;
  };

  // Content that both sites started with.
  for (const old of beforeRows) {
    const row = here.get(address(old));
    const next = liveByAddress.get(address(old)) ?? liveByAddress.get(liveRedirects.get(address(old)));
    if (next) handled.add(address(next));
    if (!row) continue; // Removed or renamed on Vercel: that stays as it is.
    if (!next) {
      if (untouched(row)) {
        await target.query("DELETE FROM entries WHERE id = $1", [row.id]);
        count.removed++;
      } else keep(row);
    } else if (!same(content(next), content(old)) && !same(content(next), content(row))) {
      if (!untouched(row) || (address(next) !== address(row) && here.has(address(next)))) keep(row);
      else await update(row, next);
    }
  }

  // Content that was written on Netlify.
  for (const next of liveRows) {
    if (handled.has(address(next))) continue;
    const row = here.get(address(next)) ?? byTitle.get(titleKey(next));
    if (row) {
      // The same article exists here. An untouched one came from a migration, so the copy finished by hand is the better one.
      if (!same(content(next), content(row))) {
        if (untouched(row)) await update(row, { ...next, slug: row.slug });
        else keep(row);
      }
      if (address(row) !== address(next) && !redirectsHere.has(address(next))) await addRedirect(target, address(next), address(row));
    } else if (!redirectsHere.has(address(next))) {
      await addRows(target, "entries", [next]);
      count.added++;
    }
  }
  for (const { from_path, to_path } of live.redirects) {
    if (from_path !== to_path) await addRedirect(target, from_path, to_path);
  }
  console.log(`Content: ${count.added} added, ${count.updated} updated, ${count.removed} removed, ${count.kept} kept as on Vercel`);
}

const addRedirect = (target, from, to) =>
  target.query("INSERT INTO redirects (from_path, to_path) VALUES ($1, $2) ON CONFLICT (from_path) DO NOTHING", [from, to]);

/** Settings are compared one field at a time, such as the phone number or the banners. */
async function mergeSettings(target, liveRows, beforeRows, latestRows) {
  const valueOf = (rows, key) => rows.find((row) => row.key === key)?.value ?? {};
  const hereRows = await readRows(target, "settings");
  for (const { key, value } of liveRows) {
    const [old, seeded, here] = [valueOf(beforeRows, key), valueOf(latestRows, key), valueOf(hereRows, key)];
    const next = { ...here };
    for (const field of Object.keys(value)) {
      if (same(value[field], old[field]) || same(value[field], here[field])) continue;
      if (same(here[field], seeded[field])) next[field] = value[field];
      else console.log(`Kept the Vercel version of setting ${key}.${field}: it was changed on both sites`);
    }
    if (same(next, here)) continue;
    await target.query(
      "INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()",
      [key, JSON.stringify(next)],
    );
    console.log(`Settings: updated ${key}`);
  }
}

/** Adds rows under new numbers and skips those that are already there. */
async function addRows(target, table, rows) {
  if (rows.length === 0) return;
  const columns = Object.keys(rows[0]).filter((column) => column !== "id").join(", ");
  const result = await target.query(
    `INSERT INTO ${table} (${columns}) SELECT ${columns} FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb) ON CONFLICT DO NOTHING`,
    [JSON.stringify(rows)],
  );
  if (table !== "entries") console.log(`Added ${result.rowCount} rows to ${table}`);
}

async function copyPictures(media) {
  if (media.length === 0) return;
  const { NETLIFY_SOURCE_SITE_ID: siteID, NETLIFY_SOURCE_TOKEN: token } = process.env;
  if (!siteID || !token) throw new Error("Set NETLIFY_SOURCE_SITE_ID and NETLIFY_SOURCE_TOKEN to copy the uploaded pictures.");
  const store = getStore({ name: "media", siteID, token });
  let copied = 0;
  for (const { key } of media) {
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
