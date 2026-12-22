import { randomUUID } from "node:crypto";
import { getStore } from "@netlify/blobs";
import { query } from "./db";

const store = () => getStore({ name: "media", consistency: "strong" });

/** Saves an upload in its two sizes, already converted to WebP by the browser. Returns its address. */
export async function saveImage(name: string, full: ArrayBuffer, small: ArrayBuffer): Promise<string> {
  const id = randomUUID();
  await Promise.all([store().set(`${id}.webp`, full), store().set(`${id}-sm.webp`, small)]);
  await query("INSERT INTO media (key, name) VALUES ($1, $2)", [id, name.slice(0, 200)]);
  return `/media/${id}.webp`;
}

export const readImage = (file: string) => store().get(file, { type: "arrayBuffer" });

export async function recentImages(limit = 60) {
  const rows = await query<{ key: string; name: string }>("SELECT key, name FROM media ORDER BY created_at DESC LIMIT $1", [limit]);
  return rows.map(({ key, name }) => ({ url: `/media/${key}.webp`, thumb: `/media/${key}-sm.webp`, name }));
}

/** WebP files start with "RIFF", four size bytes, then "WEBP". */
export function isWebp(data: ArrayBuffer): boolean {
  const text = new TextDecoder("latin1").decode(data.slice(0, 12));
  return text.startsWith("RIFF") && text.endsWith("WEBP");
}
