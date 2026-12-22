import { randomUUID } from "node:crypto";
import { getStore } from "@netlify/blobs";
import { get, put } from "@vercel/blob";
import { query } from "./db";

const store = () => getStore({ name: "media", consistency: "strong" });

async function saveFile(file: string, data: ArrayBuffer): Promise<void> {
  if (process.env.VERCEL) {
    await put(`media/${file}`, data, { access: "public", contentType: "image/webp", addRandomSuffix: false, allowOverwrite: true });
  } else {
    await store().set(file, data);
  }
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

export async function recentImages(limit = 60) {
  const rows = await query<{ key: string; name: string }>("SELECT key, name FROM media ORDER BY created_at DESC LIMIT $1", [limit]);
  return rows.map(({ key, name }) => ({ url: `/media/${key}.webp`, thumb: `/media/${key}-sm.webp`, name }));
}

/** WebP files start with "RIFF", four size bytes, then "WEBP". */
export function isWebp(data: ArrayBuffer): boolean {
  const text = new TextDecoder("latin1").decode(data.slice(0, 12));
  return text.startsWith("RIFF") && text.endsWith("WEBP");
}
