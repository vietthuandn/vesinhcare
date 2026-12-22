/** The site's main address, without a slash at the end. Netlify sets URL; Vercel sets the domain only. */
export function siteOrigin(url: URL): string {
  const vercelDomain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return process.env.URL ?? (vercelDomain ? `https://${vercelDomain}` : url.origin);
}
