import type { APIRoute } from "astro";
import { siteOrigin } from "../lib/origin";

export const GET: APIRoute = ({ url }) =>
  new Response(`User-agent: *\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${siteOrigin(url)}/sitemap.xml\n`);
