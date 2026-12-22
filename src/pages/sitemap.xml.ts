import type { APIRoute } from "astro";
import { entryUrl, sitemapEntries } from "../lib/entries";
import { siteOrigin } from "../lib/origin";

const PAGES = ["/", "/dich-vu", "/san-pham", "/cong-trinh", "/tuyen-dung", "/tin-tuc", "/gioi-thieu", "/lien-he"];

export const GET: APIRoute = async ({ url }) => {
  const origin = siteOrigin(url);
  const entries = await sitemapEntries();
  const urls = [
    ...PAGES.map((path) => `<url><loc>${origin}${path}</loc></url>`),
    ...entries.map((entry) => `<url><loc>${origin}${entryUrl(entry)}</loc><lastmod>${entry.updated_at.toISOString()}</lastmod></url>`),
  ];
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`,
    { headers: { "Content-Type": "application/xml; charset=utf-8" } },
  );
};
