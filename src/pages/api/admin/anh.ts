import type { APIRoute } from "astro";
import { isWebp, recentImages, saveImage } from "../../../lib/media";
import { json } from "../../../lib/request";

export const GET: APIRoute = async () => Response.json(await recentImages());

export const POST: APIRoute = async ({ request }) => {
  const form = await request.formData();
  const full = form.get("full");
  const small = form.get("small");
  if (!(full instanceof File) || !(small instanceof File)) return json(400, "Thiếu tệp ảnh.");
  const [fullData, smallData] = await Promise.all([full.arrayBuffer(), small.arrayBuffer()]);
  if (!isWebp(fullData) || !isWebp(smallData)) return json(400, "Tệp ảnh không hợp lệ.");
  return Response.json({ url: await saveImage(full.name, fullData, smallData) });
};
