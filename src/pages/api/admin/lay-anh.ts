import type { APIRoute } from "astro";
import { fetchImage, ImageError } from "../../../lib/remote-image";
import { json } from "../../../lib/request";

/** Fetches a picture for the browser, which cannot read pictures of other sites itself. */
export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.user?.master) return json(403, "Chỉ tài khoản quản lý chính dùng được tính năng này.");
  try {
    const { data, type } = await fetchImage((url.searchParams.get("url") ?? "").slice(0, 2000));
    return new Response(new Uint8Array(data), { headers: { "Content-Type": type, "X-Content-Type-Options": "nosniff" } });
  } catch (error) {
    if (error instanceof ImageError) return json(422, error.message);
    throw error;
  }
};
