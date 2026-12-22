import type { APIRoute } from "astro";

export const GET: APIRoute = ({ url }) =>
  new Response(`User-agent: *\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${process.env.URL ?? url.origin}/sitemap.xml\n`);
