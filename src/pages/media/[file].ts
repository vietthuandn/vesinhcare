import type { APIRoute } from "astro";
import { readImage } from "../../lib/media";

export const GET: APIRoute = async ({ params }) => {
  const file = params.file ?? "";
  const image = /^[\w-]+\.webp$/.test(file) ? await readImage(file) : null;
  if (!image) return new Response("Not found", { status: 404 });
  // Uploads never change: a new picture gets a new address.
  return new Response(image, {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=31536000, immutable",
      "Vercel-CDN-Cache-Control": "public, max-age=31536000, immutable",
      "Netlify-CDN-Cache-Control": "public, durable, max-age=31536000, immutable",
    },
  });
};
