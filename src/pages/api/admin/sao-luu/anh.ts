import type { APIRoute } from "astro";
import { isWebp, saveFiles } from "../../../../lib/media";
import { json } from "../../../../lib/request";

/** Puts back one picture under its old name. Its row in the database comes with the rest of the backup. */
export const POST: APIRoute = async ({ request }) => {
  const form = await request.formData();
  const key = String(form.get("key") ?? "");
  const full = form.get("full");
  const small = form.get("small");
  if (!/^[0-9a-f-]{36}$/.test(key) || !(full instanceof File) || !(small instanceof File)) return json(400, "Thiếu tệp ảnh.");
  const [fullData, smallData] = await Promise.all([full.arrayBuffer(), small.arrayBuffer()]);
  if (!isWebp(fullData) || !isWebp(smallData)) return json(400, "Tệp ảnh không hợp lệ.");
  await saveFiles(key, fullData, smallData);
  return json(200, "Đã lưu ảnh.");
};
