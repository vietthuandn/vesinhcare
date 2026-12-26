import { promisify } from "node:util";
import { gunzip as gunzipCallback } from "node:zlib";
import type { APIRoute } from "astro";
import { createBackup, isBackup, restoreBackup } from "../../../../lib/backup";
import { refreshPublicPages } from "../../../../lib/cache";
import { json } from "../../../../lib/request";

const gunzip = promisify(gunzipCallback);

export const GET: APIRoute = async () => Response.json(await createBackup());

/** The body is gzipped JSON, because hosts limit how large a request can be. */
export const POST: APIRoute = async ({ request, locals }) => {
  let data: unknown;
  try {
    data = JSON.parse((await gunzip(await request.arrayBuffer(), { maxOutputLength: 100_000_000 })).toString("utf8"));
  } catch {
    return json(400, "Không đọc được tệp sao lưu.");
  }
  if (!isBackup(data)) return json(400, "Tệp này không phải tệp sao lưu của trang web.");
  await restoreBackup(data);
  await refreshPublicPages(locals);
  return json(200, "Đã đưa dữ liệu vào.");
};
