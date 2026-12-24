import { randomUUID } from "node:crypto";
import { getStore } from "@netlify/blobs";
import { del, get, put } from "@vercel/blob";
import { query } from "./db";

const store = () => getStore({ name: "media", consistency: "strong" });

async function saveFile(file: string, data: ArrayBuffer): Promise<void> {
  if (process.env.VERCEL) {
    await put(`media/${file}`, data, { access: "public", contentType: "image/webp", addRandomSuffix: false, allowOverwrite: true });
  } else {
    await store().set(file, data);
  }
}

async function removeFile(file: string): Promise<void> {
  if (process.env.VERCEL) await del(`media/${file}`);
  else await store().delete(file);
}

/** Both sizes of one picture, under a given name. */
export async function saveFiles(id: string, full: ArrayBuffer, small: ArrayBuffer): Promise<void> {
  await Promise.all([saveFile(`${id}.webp`, full), saveFile(`${id}-sm.webp`, small)]);
}

/** Saves an upload in its two sizes, already converted to WebP by the browser. Returns its address. */
export async function saveImage(name: string, full: ArrayBuffer, small: ArrayBuffer): Promise<string> {
  const id = randomUUID();
  await saveFiles(id, full, small);
  await query("INSERT INTO media (key, name) VALUES ($1, $2)", [id, name.slice(0, 200)]);
  return `/media/${id}.webp`;
}

export async function readImage(file: string): Promise<BodyInit | null> {
  if (!process.env.VERCEL) return store().get(file, { type: "arrayBuffer" });
  const found = await get(`media/${file}`, { access: "public" });
  return found?.stream ?? null;
}

/** True when any entry (drafts too) or setting mentions the picture. Whole rows are searched, so new fields count by themselves. */
const IN_USE = `(EXISTS (SELECT 1 FROM entries WHERE strpos(entries::text, media.key) > 0)
  OR EXISTS (SELECT 1 FROM settings WHERE strpos(settings::text, media.key) > 0))`;

export async function recentImages(limit = 60) {
  const rows = await query<{ key: string; name: string; used: boolean }>(
    `SELECT key, name, ${IN_USE} AS used FROM media ORDER BY created_at DESC LIMIT $1`,
    [limit],
  );
  return rows.map(({ key, name, used }) => ({ key, url: `/media/${key}.webp`, thumb: `/media/${key}-sm.webp`, name, used }));
}

/**
 * Deletes a picture unless something uses it. Resolves to false when it is in use.
 * Previews have their own database but share the stored files with the live site, so they must pass `removeFiles` as false.
 */
export async function deleteImage(key: string, removeFiles: boolean): Promise<boolean> {
  const deleted = await query(`DELETE FROM media WHERE key = $1 AND NOT ${IN_USE} RETURNING key`, [key]);
  if (deleted.length === 0) return (await query("SELECT 1 FROM media WHERE key = $1", [key])).length === 0;
  if (removeFiles) {
    try {
      await Promise.all([removeFile(`${key}.webp`), removeFile(`${key}-sm.webp`)]);
    } catch (error) {
      // The picture is gone from the library; a leftover file does no harm.
      console.error("Could not remove the files of picture", key, error);
    }
  }
  return true;
}

/** WebP files start with "RIFF", four size bytes, then "WEBP". */
export function isWebp(data: ArrayBuffer): boolean {
  const text = new TextDecoder("latin1").decode(data.slice(0, 12));
  return text.startsWith("RIFF") && text.endsWith("WEBP");
}
